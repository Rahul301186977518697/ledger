/* -------------------------------------------------------------------------
   The AI brain for Ledger — talks to OpenRouter with a strict daily budget.

   Rules it lives by:
   - 50 requests a day, no exceptions (mirrors OpenRouter's free-tier cap)
   - identical requests are answered from a local cache and cost nothing
   - parallel views asking for the same thing share one request
   - if a model is busy, fall through to the next one
   - if the AI is unreachable/out of quota, callers fall back to built-in
     estimates so the app never bricks
-------------------------------------------------------------------------- */

const DEFAULT_CONFIG = {
  key: "",
  model: "google/gemma-4-31b-it:free"
};

const CONFIG_STORAGE_KEY = "finance:ai:config:v2";
const LEGACY_CONFIG_STORAGE_KEY = "finance:ai:config";
const FALLBACK_MODELS = ["google/gemma-4-26b-a4b-it:free"];

export const AI_LIMIT = 50;
const REQUEST_TIMEOUT = 18000;
const CACHE_TTL = 24 * 3600 * 1000;
const CACHE_CAP = 120;

/* ----------------------------- tiny localStorage ----------------------------- */

function lsGet(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}
function lsSet(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* best effort */ }
}

/* ----------------------------- config ----------------------------- */

export function aiGetConfig() {
  try { window.localStorage.removeItem(LEGACY_CONFIG_STORAGE_KEY); } catch { /* best effort */ }
  return { ...DEFAULT_CONFIG, ...lsGet(CONFIG_STORAGE_KEY, {}) };
}
export function aiSetConfig(patch) {
  const next = { ...aiGetConfig(), ...patch };
  lsSet(CONFIG_STORAGE_KEY, next);
  return next;
}

/* ----------------------------- daily usage ----------------------------- */

const utcDay = () => new Date().toISOString().slice(0, 10);

export function aiUsage() {
  const u = lsGet("finance:ai:usage", null);
  if (!u || u.date !== utcDay()) return { date: utcDay(), count: 0, log: [] };
  return { date: u.date, count: u.count || 0, log: u.log || [] };
}

function recordUse(kind) {
  const u = aiUsage();
  u.count += 1;
  u.log = [...u.log, { k: kind, t: Date.now() }].slice(-60);
  lsSet("finance:ai:usage", u);
}

export const aiRemaining = () => Math.max(0, AI_LIMIT - aiUsage().count);

/* ----------------------------- cache ----------------------------- */

function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return "h" + h.toString(36) + "_" + s.length.toString(36);
}

function cacheGet(k) {
  const c = lsGet("finance:ai:cache", {});
  const hit = c[k];
  if (!hit || Date.now() - hit.ts > CACHE_TTL) return null;
  return hit.data;
}
function cacheSet(k, data) {
  const c = lsGet("finance:ai:cache", {});
  c[k] = { ts: Date.now(), data };
  const trimmed = Object.entries(c)
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, CACHE_CAP);
  lsSet("finance:ai:cache", Object.fromEntries(trimmed));
}

/* parallel views asking the same question share one request */
const inflight = {};

/* ----------------------------- core request ----------------------------- */

function extractJSON(text) {
  if (!text) return null;
  const t = String(text)
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
  const s = t.indexOf("{");
  const e = t.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try { return JSON.parse(t.slice(s, e + 1)); } catch { return null; }
}

async function fetchModel(model, body, key) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT);
  let res, json;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "HTTP-Referer": (typeof location !== "undefined" && location.origin) || "https://localhost",
        "X-Title": "Ledger"
      },
      body: JSON.stringify({ ...body, model }),
      signal: ctrl.signal
    });
  } catch (e) {
    const timedOut = e && e.name === "AbortError";
    throw Object.assign(
      new Error(timedOut
        ? "The OpenRouter request timed out. Try again in a moment."
        : "Could not connect to OpenRouter. Check your internet connection and browser network/CORS errors."),
      { code: timedOut ? "timeout" : "network" }
    );
  } finally {
    clearTimeout(timer);
  }

  try { json = await res.json(); } catch { json = null; }

  if (!res.ok || (json && json.error)) {
    const status = res.status;
    const msg = (json && json.error && json.error.message) || "HTTP " + status;
    if (status === 401 || status === 403) {
      throw Object.assign(new Error("The API key was rejected (" + msg + "). Check it in Settings."), { code: "auth" });
    }
    throw Object.assign(new Error("OpenRouter " + status + ": " + msg), { code: "http", status });
  }

  const msg0 = json && json.choices && json.choices[0] && json.choices[0].message;
  const content = msg0 && (msg0.content || "").trim();
  if (!content) throw Object.assign(new Error("empty content"), { code: "empty" });
  return content;
}

async function chatJSON(kind, system, user, { maxTokens = 1600, temperature = 0.25 } = {}) {
  const cacheKey = hashStr(kind + "|" + user);
  const cached = cacheGet(cacheKey);
  if (cached) return { data: cached, cached: true };

  if (inflight[cacheKey]) {
    const data = await inflight[cacheKey];
    return { data, cached: false };
  }

  if (aiRemaining() <= 0) {
    throw Object.assign(
      new Error("The AI's " + AI_LIMIT + " daily requests are used up — it resets at midnight UTC."),
      { code: "quota" }
    );
  }

  const cfg = aiGetConfig();
  if (!cfg.key || !/^sk-or-/.test(cfg.key.trim())) {
    throw Object.assign(new Error("No valid API key set — add one in Settings."), { code: "auth" });
  }

  const models = [...new Set([cfg.model.trim(), ...FALLBACK_MODELS])].filter(Boolean);
  const body = {
    temperature,
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user }
    ]
  };

  const run = (async () => {
    let lastErr = null;
    for (let i = 0; i < models.length; i++) {
      try {
        const content = await fetchModel(models[i], body, cfg.key.trim());
        const parsed = extractJSON(content);
        if (!parsed) {
          throw Object.assign(new Error("unparseable AI reply"), { code: "badjson" });
        }
        recordUse(kind);
        cacheSet(cacheKey, parsed);
        return parsed;
      } catch (e) {
        lastErr = e;
        if (e.code === "auth" || e.code === "badjson") throw e;
        if (i === models.length - 1) throw e;
        await new Promise((r) => setTimeout(r, 700));
      }
    }
    throw lastErr;
  })();

  inflight[cacheKey] = run.then(
    (d) => { delete inflight[cacheKey]; return d; },
    (e) => { delete inflight[cacheKey]; throw e; }
  );
  return { data: await inflight[cacheKey], cached: false };
}

/* ----------------------------- personas ----------------------------- */

const VALIDATOR_SYSTEM =
  "You are the careful validation brain of a personal-finance ledger app used by one person for their own money. " +
  "For each field you are given, judge whether the typed value is realistic for that kind of entry in everyday personal finance. " +
  "Reject impossible or absurd values: typo-scale magnitudes (a lunch for $9,999,999; a budget of 9999999999999999999), " +
  "negative amounts where they cannot be, nonsense or keyboard-mash text, impossible dates (far past or far future), " +
  "and values wildly out of scale for what they claim to be. Accept unusual-but-possible values — a $2,600 laptop or a " +
  "$70 dinner once in a while can be real; you judge realism, not wisdom. " +
  "Keep 'reason' to one short plain-spoken sentence, and put a concrete corrected value in 'suggestion' (or '' if none). " +
  "'summary' is one short sentence about the whole batch. " +
  "Respond with ONLY compact JSON, no markdown fences: " +
  '{"results":[{"name":string,"verdict":"ok"|"reject","reason":string,"suggestion":string}],"summary":string}';

const WORTHIT_SYSTEM =
  "You are the honest purchase advisor inside a personal-finance ledger app. You receive one item, its price, how much " +
  "the person wants it (1-5) and exact precomputed money facts; you judge whether buying it is worth it for them right now. " +
  "Use the 'factorLabels' array as the exact six factor labels, in order, each factor with 'v' (0 to 1) and a short 'note' " +
  "explaining your weighing for THIS case using the real numbers. 'advice' is 3-6 short plain-spoken lines specific to this " +
  "item, its price, category room, goal impact and days left — most important line first, no filler. 'headline' is one " +
  "bottom-line sentence in second person, max 140 chars. 'verdict' must be one of: Worth it, Looks worth it, Sleep on it, " +
  "Hold off, Not this month — consistent with score (80+ Worth it, 65+ Looks worth it, 50+ Sleep on it, 35+ Hold off, else " +
  "Not this month); 'tone' is low|moderate|high|over to match the verdict. If the item or amount is invalid or absurd (not a " +
  "plausible price for anything), respond with {\"invalid\":true,\"reason\":string,\"suggestion\":string} instead. " +
  "Respond with ONLY compact JSON, no markdown fences: " +
  '{"score":integer,"verdict":string,"tone":string,"headline":string,"advice":[string],"factors":[{"label":string,"v":number,"note":string}]}';

const REVIEW_SYSTEM =
  "You are the quiet analytical brain of a personal-finance ledger app, writing for the one person whose ledger this is. " +
  "Look at this month's numbers and notice what actually matters: pace against budget, category spikes, goal tension, small " +
  "leaks, weekday/weekend rhythm, and — when an 'income' block is in the payload — how money in stacks up against money out. " +
  "Plain-spoken, warm, honest, zero jargon, no platitudes, and never invent numbers that are " +
  "not in the payload. 'summary' is 2-3 sentences in second person. 'captions' holds one short line each for the category pie " +
  "('category'), the cumulative spend line ('trend') and the day-by-day bars ('daily'). 'notes' holds 2-5 observations: title " +
  "max 60 chars, detail max 180 chars, severity one of low|moderate|high. " +
  "Respond with ONLY compact JSON, no markdown fences: " +
  '{"summary":string,"captions":{"category":string,"trend":string,"daily":string},"notes":[{"title":string,"detail":string,"severity":string}]}';

/* ----------------------------- endpoints ----------------------------- */

/* Validate a batch of user-entered fields. fields: [{name,label,value,kind}] */
export async function aiValidate(fields, context = {}) {
  const payload = {
    today: new Date().toISOString().slice(0, 10),
    currency: "USD",
    ...context,
    fields
  };
  const { data } = await chatJSON("validate", VALIDATOR_SYSTEM, JSON.stringify(payload), { maxTokens: 1800 });
  const results = {};
  if (Array.isArray(data.results)) {
    data.results.forEach((r) => {
      if (r && r.name) {
        results[String(r.name)] = {
          verdict: r.verdict === "reject" ? "reject" : "ok",
          reason: String(r.reason || "").slice(0, 240),
          suggestion: String(r.suggestion || "").slice(0, 160)
        };
      }
    });
  }
  return { results, summary: String(data.summary || "").slice(0, 240) };
}

const VERDICT_BANDS = [
  [80, "Worth it", "low"],
  [65, "Looks worth it", "low"],
  [50, "Sleep on it", "moderate"],
  [35, "Hold off", "high"],
  [0, "Not this month", "over"]
];
const clamp01 = (n) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0.5));

/* The worth-it verdict for one purchase. Falls back conceptually to the
   caller: throws (quota/network/badjson) and App.jsx uses its local engine. */
export async function aiWorthIt({ item, category, amount, want, labels, computed }) {
  const payload = {
    today: new Date().toISOString().slice(0, 10),
    currency: "USD",
    item, category, amount, want,
    factorLabels: labels,
    computed
  };
  const { data, cached } = await chatJSON("worth-it", WORTHIT_SYSTEM, JSON.stringify(payload), { maxTokens: 3000 });

  if (data.invalid) {
    return {
      invalid: true,
      reason: String(data.reason || "That doesn't look like a plausible amount.").slice(0, 240),
      suggestion: String(data.suggestion || "").slice(0, 160)
    };
  }

  const score = Math.max(0, Math.min(100, Math.round(Number(data.score) || 0)));
  let verdict = String(data.verdict || "").trim();
  let tone = String(data.tone || "").trim();
  const band = VERDICT_BANDS.find(([min]) => score >= min);
  if (!["Worth it", "Looks worth it", "Sleep on it", "Hold off", "Not this month"].includes(verdict)) {
    verdict = band[1];
    tone = band[2];
  }
  const toneMap = { "Worth it": "low", "Looks worth it": "low", "Sleep on it": "moderate", "Hold off": "high", "Not this month": "over" };
  if (!["low", "moderate", "high", "over", "unset"].includes(tone)) tone = toneMap[verdict] || "moderate";

  const advice = (Array.isArray(data.advice) ? data.advice : [])
    .filter((x) => typeof x === "string" && x.trim())
    .map((s) => s.trim().slice(0, 320))
    .slice(0, 6);
  if (advice.length < 2) {
    throw Object.assign(new Error("degenerate AI advice"), { code: "badjson" });
  }

  const factorLabels = Array.isArray(labels) && labels.length === 6 ? labels : ["budget fit", "this month's pace", "room in " + category, "goal impact", "hours of work", "how much you want it"];
  const factors = factorLabels.map((label, i) => {
    const f = (Array.isArray(data.factors) ? data.factors[i] : null) || {};
    return { label, v: clamp01(Number(f.v)), note: String(f.note || "").slice(0, 160) };
  });

  return {
    invalid: false,
    score, verdict, tone,
    headline: String(data.headline || "").trim().slice(0, 180) || verdict + " — " + advice[0],
    advice,
    factors,
    cached: !!cached
  };
}

/* Month review: one cached call powers the dashboard summary, chart
   captions and the insights notes. */
export async function aiMonthReview(payload) {
  const { data, cached } = await chatJSON("month-review", REVIEW_SYSTEM, JSON.stringify(payload), { maxTokens: 2600 });
  const notes = (Array.isArray(data.notes) ? data.notes : [])
    .filter((n) => n && (n.title || n.detail))
    .map((n) => ({
      title: String(n.title || "Worth a look").slice(0, 80),
      detail: String(n.detail || "").slice(0, 260),
      severity: ["low", "moderate", "high"].includes(n.severity) ? n.severity : "low"
    }))
    .slice(0, 6);
  const caps = data.captions && typeof data.captions === "object" ? data.captions : {};
  return {
    summary: String(data.summary || "").slice(0, 600),
    captions: {
      category: String(caps.category || "").slice(0, 200),
      trend: String(caps.trend || "").slice(0, 200),
      daily: String(caps.daily || "").slice(0, 200)
    },
    notes,
    cached: !!cached
  };
}
