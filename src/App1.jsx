import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend
} from "recharts";
import {
  Home, PlusCircle, BarChart3, Target, HelpCircle, TrendingUp, TrendingDown, Settings as SettingsIcon,
  AlertTriangle, CheckCircle2, Trash2, Wallet, ArrowRight, Info, Loader2, Lightbulb
} from "lucide-react";
import { aiValidate, aiWorthIt, aiMonthReview, aiUsage, aiGetConfig, aiSetConfig, AI_LIMIT } from "./ai.js";

/* ----------------------------- constants ----------------------------- */

const CATEGORIES = ["Food", "Transport", "Housing", "Bills", "Shopping", "Entertainment", "Health", "Other"];

const CATEGORY_COLOR = {
  Food: "#B8863B", Transport: "#4C6B72", Housing: "#6B5B95", Bills: "#A23E34",
  Shopping: "#C77B4F", Entertainment: "#3F6E52", Health: "#7A8C5C", Other: "#8A8375"
};

/* where money can come from (the income side of the ledger) */
const SOURCES = ["Salary", "Side hustle", "Refund", "Gift", "Interest", "Other"];

/* colors for user-added categories — picked by name hash so a category keeps
   its color across visits even if the list order changes */
const CUSTOM_PALETTE = ["#5B7A9C", "#9C5B7A", "#5C8A7A", "#8A6B9C", "#9C7A5B", "#6B8A5C", "#8A5B5B", "#5B6B8A"];
function strHash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}
const catColor = (c) => CATEGORY_COLOR[c] || CUSTOM_PALETTE[strHash(c) % CUSTOM_PALETTE.length];

const DAY_MS = 86400000;

/* ----------------------------- helpers ----------------------------- */

const uid = () => Math.random().toString(36).slice(2, 10);
const fmt = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString();
const fmt2 = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toFixed(2);
const daysInMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const sameMonth = (dateStr, ref) => {
  const d = new Date(dateStr + "T00:00:00");
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
};
const monthLabel = (d) => d.toLocaleString(undefined, { month: "long", year: "numeric" });
const sum = (arr, key) => arr.reduce((s, x) => s + (Number(x[key]) || 0), 0);

/* ----------------------------- responsive helpers ----------------------------- */

function useMedia(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (e) => setMatches(e.matches);
    setMatches(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else mq.removeListener(onChange);
    };
  }, [query]);
  return matches;
}

function getMonthExpenses(expenses, ref = new Date()) {
  return expenses.filter((e) => sameMonth(e.date, ref));
}

function categoryTotals(expenses) {
  const totals = {};
  CATEGORIES.forEach((c) => (totals[c] = 0));
  expenses.forEach((e) => { totals[e.category] = (totals[e.category] || 0) + Number(e.amount); });
  return totals;
}

function computeRisk(expenses, settings) {
  const now = new Date();
  const monthExp = getMonthExpenses(expenses, now);
  const spent = sum(monthExp, "amount");
  const day = now.getDate();
  const totalDays = daysInMonth(now);
  const dailyRate = day > 0 ? spent / day : 0;
  const projected = dailyRate * totalDays;
  const budget = Number(settings.monthlyBudget) || 0;
  const pct = budget > 0 ? (projected / budget) * 100 : 0;
  const remaining = budget - spent;
  let level = "low";
  if (budget > 0) {
    if (spent > budget) level = "over";
    else if (pct >= 100) level = "high";
    else if (pct >= 80) level = "moderate";
    else level = "low";
  } else {
    level = "unset";
  }
  return { spent, projected, budget, pct, dailyRate, remaining, day, totalDays, level };
}

function computeGoalStatus(goal) {
  const now = new Date();
  const deadline = new Date(goal.deadline + "T00:00:00");
  const monthsLeft = Math.max(0.25, (deadline - now) / (DAY_MS * 30.44));
  const remaining = Math.max(0, Number(goal.targetAmount) - Number(goal.savedAmount));
  const requiredMonthly = remaining / monthsLeft;
  const contribution = Number(goal.monthlyContribution) || 0;
  const onTrack = remaining === 0 || contribution >= requiredMonthly * 0.97;
  const pct = goal.targetAmount > 0 ? Math.min(100, (goal.savedAmount / goal.targetAmount) * 100) : 0;
  const monthsToFinish = contribution > 0 ? remaining / contribution : Infinity;
  return { remaining, monthsLeft, requiredMonthly, onTrack, pct, monthsToFinish };
}

/* ----- "should I buy this?" — a worth-it advisor, not a yes/no machine ----- */

const WANT_LEVELS = [
  { v: 1, label: "just curious" },
  { v: 2, label: "kind of" },
  { v: 3, label: "want it" },
  { v: 4, label: "really want it" },
  { v: 5, label: "need it" }
];

const ITEM_HINTS = [
  { re: /coffee|latte|boba|bubble ?tea|energy drink|snack|lunch|dinner|takeout|takeaway|doordash|uber ?eats|delivery|pizza/i, kind: "treat" },
  { re: /phone|laptop|macbook|ipad|tablet|console|playstation|xbox|nintendo|switch|tv|monitor|camera|airpods|headphones|earbuds|drone|speaker/i, kind: "big-ticket" },
  { re: /shoes|sneakers|jacket|hoodie|jeans|shirt|dress|coat|bag|purse|watch|clothes/i, kind: "wearable" },
  { re: /game|steam|fortnite|minecraft|roblox|dlc|skin|collectible|figure|lego|vinyl|book/i, kind: "fun" },
  { re: /gift|present|birthday|anniversary|wedding/i, kind: "gift" },
  { re: /concert|festival|ticket|flight|hotel|trip|vacation|course|class/i, kind: "experience" }
];

const KIND_ADVICE = {
  treat: "Small treats are about frequency, not this one purchase — watch the habit, not the cup.",
  "big-ticket": "For big-ticket stuff, check refurbished or last-gen first — often 20–30% less for nearly the same thing. Sale dates are worth waiting for.",
  wearable: "Clothes math: cost-per-wear is the honest price. Worn weekly, even a pricey jacket gets cheap — worn twice ever, it never does.",
  fun: "Fun money is allowed — just make sure it comes out of what's left this month, not out of a goal.",
  gift: "Gifts for people you love almost never qualify as regret — the only question is whether the month can absorb it.",
  experience: "Experiences tend to beat stuff on the regret scale. The only real question is whether the timing works."
};

function analyzePurchase({ amount, category, item, want = 3 }, expenses, goals, settings) {
  const amt = Number(amount) || 0;
  const risk = computeRisk(expenses, settings);
  const remainingBudget = risk.remaining;
  const daysLeft = Math.max(1, risk.totalDays - risk.day + 1);
  const pctOfRemaining = risk.budget > 0 ? (remainingBudget !== 0 ? (amt / Math.max(remainingBudget, 1)) * 100 : 999) : null;
  const hourlyWage = Number(settings.hourlyWage) || (Number(settings.monthlyIncome) ? Number(settings.monthlyIncome) / 160 : 0);
  const hoursOfWork = hourlyWage > 0 ? amt / hourlyWage : null;
  const monthExp = getMonthExpenses(expenses);
  const catSpent = sum(monthExp.filter((e) => e.category === category), "amount");
  const catBudget = Number(settings.categoryBudgets?.[category]) || 0;

  const goalImpacts = goals.map((g) => {
    const dailyContribution = (Number(g.monthlyContribution) || 0) / 30.44;
    const delayDays = dailyContribution > 0 ? amt / dailyContribution : null;
    return { id: g.id, name: g.name, delayDays };
  });
  const worstGoalDelay = goalImpacts.reduce((m, g) => (g.delayDays && g.delayDays > (m?.delayDays || 0) ? g : m), null);

  /* ---- factor scores: 0 (bad) → 1 (great) ---- */
  const noBudget = risk.budget <= 0;
  const dailyAllowance = noBudget ? null : Math.max(0, remainingBudget) / daysLeft;

  let budgetFit;
  if (noBudget) budgetFit = 0.5;
  else if (remainingBudget <= 0) budgetFit = 0;
  else {
    const r = amt / Math.max(remainingBudget, 1);
    budgetFit = r <= 0.05 ? 1 : r <= 0.15 ? 0.85 : r <= 0.3 ? 0.65 : r <= 0.5 ? 0.4 : r <= 0.75 ? 0.2 : 0.05;
  }

  let pace;
  if (noBudget) pace = 0.5;
  else if (risk.level === "over") pace = 0.05;
  else {
    pace = risk.pct <= 80 ? 0.9 : risk.pct <= 100 ? 0.6 : risk.pct <= 115 ? 0.3 : 0.1;
  }

  let catRoom;
  if (!catBudget) catRoom = 0.6;
  else {
    const r = (catSpent + amt) / catBudget;
    catRoom = r <= 0.7 ? 1 : r <= 0.9 ? 0.75 : r <= 1 ? 0.5 : 0.15;
  }

  let goalCost;
  if (!worstGoalDelay) goalCost = 0.8;
  else {
    const d = worstGoalDelay.delayDays;
    goalCost = d <= 1 ? 1 : d <= 3 ? 0.8 : d <= 7 ? 0.6 : d <= 21 ? 0.35 : 0.15;
  }

  const effort = hoursOfWork === null ? 0.5 : hoursOfWork <= 1 ? 1 : hoursOfWork <= 4 ? 0.85 : hoursOfWork <= 8 ? 0.65 : hoursOfWork <= 16 ? 0.4 : 0.2;
  const desire = [0.15, 0.35, 0.6, 0.85, 1][Math.min(4, Math.max(0, (Number(want) || 3) - 1))];

  const FACTORS = [
    { label: "budget fit", w: 0.3, v: budgetFit },
    { label: "this month's pace", w: 0.15, v: pace },
    { label: `room in ${category}`, w: 0.12, v: catRoom },
    { label: "goal impact", w: 0.13, v: goalCost },
    { label: "hours of work", w: 0.1, v: effort },
    { label: "how much you want it", w: 0.2, v: desire }
  ];
  const score = Math.round(FACTORS.reduce((s, f) => s + f.w * f.v, 0) * 100);

  /* ---- verdict: considered, not a knee-jerk yes ---- */
  let verdict, tone;
  if (noBudget) { verdict = "Hard to say yet"; tone = "unset"; }
  else if (score >= 80) { verdict = "Worth it"; tone = "low"; }
  else if (score >= 65) { verdict = "Looks worth it"; tone = "low"; }
  else if (score >= 50) { verdict = "Sleep on it"; tone = "moderate"; }
  else if (score >= 35) { verdict = "Hold off"; tone = "high"; }
  else { verdict = "Not this month"; tone = "over"; }

  /* ---- suggested wait (rule-of-thumb cooling-off) ---- */
  let waitDays = 0;
  if (!noBudget && score < 80) {
    if (dailyAllowance !== null && amt > dailyAllowance * 3) waitDays = 3;
    else if (dailyAllowance !== null && amt > dailyAllowance) waitDays = 1;
    else if (score < 65) waitDays = 1;
  }

  /* ---- the advice: personal, about THIS item, THIS cost, THIS budget ---- */
  const advice = [];
  const name = (item || "").trim();
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  if (noBudget) {
    advice.push("No monthly budget set — set one in Setup and this answer gets a lot sharper. Right now it's a coin flip with extra steps.");
  } else {
    const after = remainingBudget - amt;
    if (after >= 0) {
      advice.push(`Pay for it and ${fmt(after)} would be left to carry the last ${daysLeft} day${daysLeft === 1 ? "" : "s"} of the month — about ${fmt2(after / daysLeft)} a day.`);
    } else {
      advice.push(`The money isn't there: buying it now puts you ${fmt(-after)} into next month before the month even starts.`);
    }

    if (remainingBudget < amt) {
      // waiting doesn't fix being short — the actionable advice is a save-up plan
      advice.push(`A cleaner path: set aside ${fmt2(amt / 4)} a week and buy it outright in about a month — no budget damage, no card hangover.`);
    } else if (waitDays === 3) advice.push("This costs more than a few days of spending money, so the 72-hour rule applies. Still want it Thursday? Then it's probably real.");
    else if (waitDays === 1) advice.push("Give it a day before pulling the trigger — a surprising number of wants don't survive a night's sleep.");

    if (worstGoalDelay && worstGoalDelay.delayDays > 2) {
      advice.push(`Heads up: this pushes "${worstGoalDelay.name}" back roughly ${Math.round(worstGoalDelay.delayDays)} days. Only you know if that trade is worth it.`);
    }

    if (catBudget > 0 && catSpent + amt > catBudget) {
      advice.push(`${category} is already at ${fmt(catSpent)} of its ${fmt(catBudget)} line — this tips it over. Accept that knowingly, or trim somewhere else.`);
    }

    if (want >= 4) advice.push("You clearly want this one — so the real question is timing, not desire. If the money works, don't guilt yourself out of it.");
    else if (want <= 2) advice.push(`You're lukewarm about it. A ${fmt(amt)} "meh" is exactly the kind of purchase future-you returns — or worse, never does.`);

    const kind = name ? (ITEM_HINTS.find((h) => h.re.test(name))?.kind) : null;
    if (kind && KIND_ADVICE[kind]) advice.push(KIND_ADVICE[kind]);

    if (want >= 4 && budgetFit <= 0.4) {
      advice.push("Wanting it badly doesn't change the math — it just makes the wait feel longer. The budget side of this is still shaky.");
    } else if (want <= 2 && budgetFit >= 0.85 && score >= 65) {
      advice.push("Money-wise it's fine — the hesitation is coming from you, not the wallet. That's worth listening to.");
    }

    advice.splice(6);
  }

  /* ---- one-sentence bottom line ---- */
  let headline;
  if (noBudget) headline = "Set a budget first — then ask me again.";
  else if (remainingBudget < 0) headline = `${name ? cap(name) : "This purchase"} is next-month money — this month is already spent.`;
  else if (verdict === "Worth it") headline = `${name ? cap(name) : "This"} fits. It's ${Math.round(pctOfRemaining)}% of what's left and the month absorbs it.`;
  else if (verdict === "Looks worth it") headline = `${name ? cap(name) : "This"} fits, with room to spare${waitDays ? " — but a short wait wouldn't hurt" : ""}.`;
  else if (verdict === "Sleep on it") headline = waitDays
    ? `The math is tight but not fatal — sleep on it${waitDays === 3 ? " for a few days" : ""}, then decide.`
    : `It fits, but it's a real chunk of what's left — make sure ${name ? `"${name}"` : "it"} beats whatever else that money could do.`;
  else if (verdict === "Hold off") headline = "The money math leans no right now. If it can wait, let it wait.";
  else headline = "The money math says no for now — save up for it, or wait for a fresh month.";

  return { amt, pctOfRemaining, hoursOfWork, catSpent, catBudget, goalImpacts, worstGoalDelay, verdict, tone, advice, remainingBudget, risk, score, factors: FACTORS, waitDays, headline, noBudget, daysLeft };
}

function detectTrends(expenses, income = []) {
  const trends = [];
  const now = new Date();
  const thisMonth = getMonthExpenses(expenses, now);
  const lastMonthRef = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = getMonthExpenses(expenses, lastMonthRef);

  // weekday vs weekend
  const wd = { spend: 0, days: new Set() };
  const we = { spend: 0, days: new Set() };
  thisMonth.forEach((e) => {
    const d = new Date(e.date + "T00:00:00");
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;
    (isWeekend ? we : wd).spend += Number(e.amount);
    (isWeekend ? we : wd).days.add(e.date);
  });
  const wdAvg = wd.days.size ? wd.spend / wd.days.size : 0;
  const weAvg = we.days.size ? we.spend / we.days.size : 0;
  if (weAvg > 0 && wdAvg > 0 && weAvg > wdAvg * 1.3) {
    trends.push({
      type: "pattern", severity: "moderate", title: "Weekends cost more",
      detail: `You average ${fmt(weAvg)}/day on weekends versus ${fmt(wdAvg)}/day on weekdays this month.`
    });
  }

  // category month-over-month
  const curCat = categoryTotals(thisMonth);
  const prevCat = categoryTotals(lastMonth);
  [...new Set([...Object.keys(prevCat), ...Object.keys(curCat)])].forEach((c) => {
    if (prevCat[c] > 20 && curCat[c] > prevCat[c] * 1.25) {
      const change = Math.round(((curCat[c] - prevCat[c]) / prevCat[c]) * 100);
      trends.push({
        type: "category", severity: "moderate", title: `${c} spending is climbing`,
        detail: `Up ${change}% versus last month (${fmt(prevCat[c])} → ${fmt(curCat[c])}).`
      });
    }
  });

  // money in vs money out (only when the user logs income)
  const inTotal = sum(getMonthExpenses(income, now), "amount");
  if (inTotal > 0) {
    const net = inTotal - sum(thisMonth, "amount");
    trends.push({
      type: "pattern", severity: net < 0 ? "moderate" : "low",
      title: net < 0 ? "Spending is outpacing money in" : `Keeping about ${Math.round((Math.max(0, net) / inTotal) * 100)}% of what comes in`,
      detail: `${fmt(inTotal)} came in this month and ${fmt(sum(thisMonth, "amount"))} went out — a net of ${net < 0 ? fmt(net) : "+" + fmt(net)} so far.`
    });
  }

  // small frequent purchases
  const small = thisMonth.filter((e) => Number(e.amount) < 10);
  const smallSum = sum(small, "amount");
  if (small.length >= 8) {
    trends.push({
      type: "habit", severity: "low", title: "Small purchases are adding up",
      detail: `${small.length} purchases under $10 this month total ${fmt(smallSum)}.`
    });
  }

  // spending streak
  const uniqueDays = [...new Set(thisMonth.map((e) => e.date))].sort();
  let streak = 0, maxStreak = 0;
  for (let i = 0; i < uniqueDays.length; i++) {
    if (i === 0) { streak = 1; }
    else {
      const prev = new Date(uniqueDays[i - 1] + "T00:00:00");
      const cur = new Date(uniqueDays[i] + "T00:00:00");
      streak = (cur - prev === DAY_MS) ? streak + 1 : 1;
    }
    maxStreak = Math.max(maxStreak, streak);
  }
  if (maxStreak >= 6) {
    trends.push({
      type: "habit", severity: "low", title: "Daily spending streak",
      detail: `You've logged an expense on ${maxStreak} consecutive days this month.`
    });
  }

  if (trends.length === 0) {
    trends.push({ type: "ok", severity: "low", title: "No unusual patterns yet", detail: "Keep logging expenses — patterns become clearer after a few weeks of data." });
  }
  return trends;
}

/* ----------------------------- storage (browser localStorage) ----------------------------- */
/* Standalone build: uses localStorage instead of the Claude.ai artifact storage API.
   Data lives only in this browser, on this machine. */

async function loadKey(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw !== null ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
async function saveKey(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* best effort */ }
}

/* ----------------------------- small UI atoms ----------------------------- */

function ToneBadge({ tone, children }) {
  const map = {
    low: { bg: "#EAF1E9", fg: "#2E5A3F", bd: "#BFD8C3" },
    moderate: { bg: "#FBF0DD", fg: "#8A5B15", bd: "#EAD2A0" },
    high: { bg: "#FBE7E2", fg: "#8C3323", bd: "#EFC1B4" },
    over: { bg: "#F7DEDA", fg: "#7A2A1D", bd: "#E7AA9A" },
    unset: { bg: "#EFEDE6", fg: "#5C574B", bd: "#DAD5C8" }
  };
  const s = map[tone] || map.unset;
  return (
    <span style={{
      background: s.bg, color: s.fg, border: `1px solid ${s.bd}`,
      borderRadius: "11px 14px 10px 13px", padding: "4px 12px", fontSize: 13, fontWeight: 600,
      display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
      transform: "rotate(-0.6deg)", boxShadow: "0 1px 2px rgba(70,55,20,.08)"
    }}>{children}</span>
  );
}

function Card({ children, style, className }) {
  return (
    <div className={"card-hover" + (className ? " " + className : "")} style={{
      background: "#FDFCF8", border: "1px solid #E2DBC7", borderRadius: "12px 9px 13px 10px",
      padding: "20px 22px", boxShadow: "0 1px 2px rgba(60,48,20,.05), 0 4px 12px rgba(60,48,20,.05)",
      ...style
    }}>{children}</div>
  );
}

function SectionTitle({ eyebrow, title, sub }) {
  const narrow = useMedia("(max-width: 880px)");
  return (
    <div style={{ marginBottom: 20 }}>
      {eyebrow && <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18, color: "#8A6B2E", marginBottom: 2, transform: "rotate(-0.8deg)", width: "fit-content" }}>{eyebrow}</div>}
      <h2 style={{ fontFamily: "'Fraunces', serif", fontWeight: 600, fontSize: narrow ? 22 : 26, color: "#20302B", margin: 0 }}>{title}</h2>
      <div className="squiggle" style={{ width: 128, marginTop: 7 }} />
      {sub && <div style={{ color: "#5C574B", fontSize: 14.5, marginTop: 8, maxWidth: 560 }}>{sub}</div>}
    </div>
  );
}

function NumField({ label, value, onChange, prefix = "$", placeholder, onKeyDown }) {
  return (
    <label style={{ display: "block", fontSize: 13.5, color: "#5C574B", fontWeight: 600 }}>
      {label}
      <div className="ledger-line" style={{ display: "flex", alignItems: "center", marginTop: 6, borderBottom: "2px solid #D5CDB3", background: "transparent", padding: "0 4px" }}>
        {prefix && <span style={{ color: "#8A8375", fontFamily: "'IBM Plex Mono', monospace" }}>{prefix}</span>}
        <input
          type="number" value={value} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          style={{ border: "none", outline: "none", padding: "9px 8px", width: "100%", fontFamily: "'IBM Plex Mono', monospace", fontSize: 15, background: "transparent" }}
        />
      </div>
    </label>
  );
}

/* ----------------------------- shared AI bits ----------------------------- */

const AI_MODEL_SUGGESTIONS = [
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free"
];

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/* ---- local sanity net ----
   The AI is the first gate for every value, but when it can't be reached
   (offline, out of daily requests) these plain checks keep the obviously
   impossible values out of the ledger anyway. */
function localSanity(fields) {
  const out = {};
  const reject = (name, reason) => { out[name] = { verdict: "reject", reason, suggestion: "" }; };
  fields.forEach((f) => {
    const v = String(f.value ?? "").trim();
    if (f.kind === "money" || f.kind === "monthly-money") {
      const n = Number(v);
      if (!v || !Number.isFinite(n) || n < 0) reject(f.name, "that number isn't a usable amount");
      else if (n >= 10000000) reject(f.name, "that's ten million dollars or more — no personal entry is that big, it's almost certainly a typo");
    } else if (f.kind === "date") {
      const d = new Date(v + "T00:00:00");
      const maxY = new Date().getFullYear() + 2;
      if (!v || isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getFullYear() > maxY) reject(f.name, "that date is outside anything a ledger can use");
    } else if (f.kind === "text" || f.kind === "category") {
      if (!v) reject(f.name, "this can't be empty");
      else if (v.length > 120) reject(f.name, "that's too long to be a useful label — keep it under 120 characters");
    }
  });
  return out;
}

function AiFieldError({ err }) {
  if (!err) return null;
  return (
    <div className="fade-in" style={{ marginTop: 7, fontSize: 13, color: "#8C3323", display: "flex", gap: 7, alignItems: "flex-start" }}>
      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>
        {err.reason}
        {err.suggestion ? <span style={{ color: "#5C574B" }}> — try: {err.suggestion}</span> : null}
      </span>
    </div>
  );
}

function AiQuotaNote({ state }) {
  const text = state === "quota"
    ? "The AI has used all " + AI_LIMIT + " of its requests for today — it resets at midnight UTC. Built-in estimates are filling in until then."
    : "Couldn't reach the AI just now, so the built-in estimates are filling in. It comes back on its own.";
  return (
    <div className="sticky fade-in" style={{ padding: "10px 14px", fontSize: 13, color: "#7A4A12", display: "flex", gap: 9, alignItems: "flex-start" }}>
      <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
      <span>{text}</span>
    </div>
  );
}

function AiBusyLine({ text }) {
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", color: "#7A6B4A" }}>
      <Loader2 className="spin" size={16} />
      <span className="blink" style={{ fontFamily: "'Caveat', cursive", fontSize: 17.5 }}>{text}</span>
    </div>
  );
}

function buildReviewPayload(expenses, goals, settings, income = []) {
  const now = new Date();
  const risk = computeRisk(expenses, settings);
  const totals = categoryTotals(getMonthExpenses(expenses, now));
  const recent = [...expenses]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 30)
    .map((e) => ({ d: e.date, c: e.category, a: r2(e.amount), n: (e.note || "").slice(0, 60) }));
  return {
    today: now.toISOString().slice(0, 10),
    month: monthLabel(now),
    budget: r2(risk.budget),
    spent: r2(risk.spent),
    projected: r2(risk.projected),
    pacePct: Math.round(risk.pct),
    day: risk.day,
    daysInMonth: risk.totalDays,
    dailyRate: r2(risk.dailyRate),
    categories: Object.fromEntries(Object.entries(totals).filter(([, v]) => v > 0).map(([k, v]) => [k, r2(v)])),
    goals: goals.map((g) => ({
      name: g.name, saved: r2(g.savedAmount), target: r2(g.targetAmount),
      monthly: r2(g.monthlyContribution), deadline: g.deadline
    })),
    ...(income.length ? {
      income: {
        totalThisMonth: r2(sum(getMonthExpenses(income, now), "amount")),
        sources: income.reduce((acc, e) => { if (sameMonth(e.date, now)) acc[e.source] = r2((acc[e.source] || 0) + Number(e.amount)); return acc; }, {}),
        recent: [...income].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8).map((e) => ({ d: e.date, s: e.source, a: r2(e.amount) }))
      }
    } : {}),
    recent
  };
}

/* One shared month review: the dashboard summary, chart captions and insight
   notes all come from this single cached AI call. */
function useAiReview(expenses, goals, settings, income = []) {
  const [st, setSt] = useState({ state: "idle", data: null });
  useEffect(() => {
    if (!expenses.length) { setSt({ state: "empty", data: null }); return; }
    let alive = true;
    setSt((prev) => (prev.data ? { ...prev, stale: true } : { state: "loading", data: null }));
    const payload = buildReviewPayload(expenses, goals, settings, income);
    const t = setTimeout(() => {
      aiMonthReview(payload)
        .then((r) => { if (alive) setSt({ state: "ok", data: r, cached: r.cached }); })
        .catch((e) => { if (alive) setSt({ state: e.code === "quota" ? "quota" : "offline", data: null, message: e.message }); });
    }, 450);
    return () => { alive = false; clearTimeout(t); };
  }, [expenses, goals, settings, income]);
  return st;
}

/* ----------------------------- views ----------------------------- */

/* the money-in strip on Home: what came in this month, where from, and the
   net position after spending — with delete buttons for tidy-ups */
function MoneyInStrip({ income, spent, onAdd, removeIncome }) {
  const total = sum(getMonthExpenses(income, new Date()), "amount");
  const recent = [...income].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);
  const net = total - spent;
  return (
    <Card className="rise d3" style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "flex-start" }}>
        <div style={{ flexShrink: 0, minWidth: 150 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <TrendingUp size={16} color="#3F6E52" />
            <span style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, lineHeight: 1.1 }}>money in</span>
          </div>
          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 26, color: "#20302B", marginTop: 3 }}>{fmt(total)}</div>
          <div style={{ fontSize: 12.5, color: "#8A8375" }}>logged this month</div>
          {income.length > 0 && (
            <div style={{ fontSize: 13, color: net < 0 ? "#8C3323" : "#3F6E52", marginTop: 4 }}>
              after spending, net {net < 0 ? fmt(net) : "+" + fmt(net)}
            </div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 220 }}>
          {recent.length === 0 ? (
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 16.5, color: "#8A8375", padding: "4px 0 8px" }}>
              nothing logged in yet — salary, refunds, gifts, side gigs all count.
            </div>
          ) : (
            recent.map((e) => (
              <div key={e.id} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "6px 0", borderBottom: "1px dotted #CFC7AC", fontSize: 13.5 }}>
                <span style={{ color: "#20302B", fontWeight: 600, flexShrink: 0 }}>{e.source}</span>
                {e.note && <span style={{ color: "#8A8375", overflowWrap: "anywhere" }}>— {e.note}</span>}
                <span style={{ marginLeft: "auto", color: "#5C574B", flexShrink: 0 }}>{e.date}</span>
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#3F6E52", flexShrink: 0 }}>+{fmt2(Number(e.amount))}</span>
                <button onClick={() => removeIncome(e.id)} style={iconBtnStyle} aria-label="remove income entry"><Trash2 size={12} /></button>
              </div>
            ))
          )}
          <button onClick={onAdd} style={{ ...btnStyle("ghost"), marginTop: 6, padding: "4px 0", color: "#3F6E52" }}>
            <TrendingUp size={14} /> Log money in <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </Card>
  );
}

function Dashboard({ expenses, goals, settings, income, removeIncome, goAdd, setTab }) {
  const risk = useMemo(() => computeRisk(expenses, settings), [expenses, settings]);
  const trends = useMemo(() => detectTrends(expenses, income), [expenses, income]);
  const totals = useMemo(() => categoryTotals(getMonthExpenses(expenses)), [expenses]);
  const topCats = Object.entries(totals).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const recent = [...expenses].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
  const narrow = useMedia("(max-width: 880px)");
  const review = useAiReview(expenses, goals, settings, income);
  const noticed = review.state === "ok" && review.data?.notes?.length
    ? review.data.notes
    : trends.slice(0, 3);

  const toneForLevel = { low: "low", moderate: "moderate", high: "high", over: "over", unset: "unset" }[risk.level];
  const levelText = {
    low: "On track", moderate: "Watch your pace", high: "Trending over budget",
    over: "Already over budget", unset: "No budget yet — set one below"
  }[risk.level];

  return (
    <div>
      <SectionTitle eyebrow={monthLabel(new Date())} title="This month, at a glance" />
      {expenses.length > 0 && (
        <Card className="rise d1" style={{ marginBottom: 18 }}>
          {review.state === "loading" && <AiBusyLine text="asking the AI about this month…" />}
          {(review.state === "quota" || review.state === "offline") && <AiQuotaNote state={review.state} />}
          {review.state === "ok" && review.data?.summary && (
            <div className="fade-in">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6, marginBottom: 5 }}>
                <span style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#8A6B2E", fontWeight: 700, transform: "rotate(-0.8deg)", width: "fit-content" }}>the AI's read</span>
                {review.cached && <span style={{ fontSize: 11.5, color: "#8A8375" }}>from earlier today</span>}
              </div>
              <div style={{ fontFamily: "'Fraunces', serif", fontSize: 15.5, color: "#3E3325", lineHeight: 1.55 }}>{review.data.summary}</div>
            </div>
          )}
          {review.state === "empty" && (
            <div style={{ fontFamily: "'Caveat', cursive", color: "#8A8375", fontSize: 16.5 }}>Log a few expenses and the AI will start weighing in here.</div>
          )}
        </Card>
      )}
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.3fr 1fr", gap: 18, marginBottom: 18 }}>
        <Card className="rise d1">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, lineHeight: 1 }}>spent so far</div>
              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 34, color: "#20302B", marginTop: 4 }}>{fmt(risk.spent)}</div>
              {risk.budget > 0 && <div style={{ color: "#5C574B", fontSize: 13.5, marginTop: 4 }}>of {fmt(risk.budget)} budget · day {risk.day} of {risk.totalDays}</div>}
            </div>
            <ToneBadge tone={toneForLevel}>
              {risk.level === "over" || risk.level === "high" ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
              {levelText}
            </ToneBadge>
          </div>
          {risk.budget > 0 && (
            <>
              <div style={{ height: 11, background: "#EDE7D4", borderRadius: "5px 4px 6px 4px", marginTop: 16, overflow: "hidden", boxShadow: "inset 0 1px 2px rgba(70,55,20,.12)" }}>
                <div style={{
                  height: "100%", width: `${Math.min(100, (risk.spent / risk.budget) * 100)}%`,
                  background: risk.level === "over" ? "#A23E34" : risk.level === "high" ? "#C77B4F" : risk.level === "moderate" ? "#B8863B" : "#3F6E52",
                  borderRadius: "4px 5px 4px 6px", transition: "width .4s"
                }} />
              </div>
              <div style={{ fontSize: 13.5, color: "#5C574B", marginTop: 10 }}>
                At today's pace, this month projects to <strong style={{ color: "#20302B" }}>{fmt(risk.projected)}</strong>
                {risk.budget > 0 && ` (${Math.round(risk.pct)}% of budget)`}.
              </div>
            </>
          )}
          {risk.budget === 0 && (
            <button onClick={() => setTab("settings")} style={btnStyle("outline")}>Set a monthly budget <ArrowRight size={14} /></button>
          )}
        </Card>

        <Card className="rise d2">
          <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>where it went</div>
          {topCats.length === 0 && <div style={{ fontFamily: "'Caveat', cursive", color: "#8A8375", fontSize: 17 }}>Nothing logged yet this month.</div>}
          {topCats.map(([c, v]) => (
            <div key={c} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 9 }}>
              <span style={{ width: 10, height: 10, borderRadius: "3px 5px 4px 3px", background: catColor(c), flexShrink: 0, transform: "rotate(8deg)" }} />
              <span style={{ fontSize: 14, color: "#20302B", flex: 1 }}>{c}</span>
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 14, color: "#5C574B" }}>{fmt(v)}</span>
            </div>
          ))}
        </Card>
      </div>

      <MoneyInStrip income={income} spent={risk.spent} onAdd={() => goAdd("income")} removeIncome={removeIncome} />

      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 18 }}>
        <Card className="rise d4">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, lineHeight: 1.1 }}>latest entries</div>
            <button onClick={() => goAdd("expense")} style={{ ...btnStyle("ghost"), padding: "4px 10px" }}>Add <PlusCircle size={14} /></button>
          </div>
          {recent.length === 0 && <div style={{ fontFamily: "'Caveat', cursive", color: "#8A8375", fontSize: 17 }}>Nothing here yet — write down your first one.</div>}
          {recent.map((e) => (
            <div key={e.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", rowGap: 2, gap: 10, padding: "8px 0", borderBottom: "1px dotted #CFC7AC", fontSize: 14 }}>
              <div>
                <span style={{ color: "#20302B" }}>{e.category}</span>
                {e.note && <span style={{ color: "#8A8375" }}> — {e.note}</span>}
              </div>
              <div style={{ display: "flex", gap: 10, color: "#5C574B" }}>
                <span>{e.date}</span>
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#20302B" }}>{fmt2(Number(e.amount))}</span>
              </div>
            </div>
          ))}
        </Card>

        <Card className="rise d5">
          <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>
            {review.state === "ok" && review.data?.notes?.length ? "things the AI noticed" : "things I noticed"}
          </div>
          {noticed.map((t, i) => (
            <div key={i} style={{ display: "flex", gap: 10, padding: "9px 0", borderBottom: i < noticed.length - 1 ? "1px dotted #CFC7AC" : "none" }}>
              <TrendingUp size={16} color="#B8863B" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 14, color: "#20302B", fontWeight: 600 }}>{t.title}</div>
                <div style={{ fontSize: 13, color: "#5C574B", marginTop: 2 }}>{t.detail}</div>
              </div>
            </div>
          ))}
          <button onClick={() => setTab("insights")} style={{ ...btnStyle("ghost"), marginTop: 10, padding: "4px 0" }}>See all insights <ArrowRight size={14} /></button>
        </Card>
      </div>
    </div>
  );
}

function AddExpense({ addExpense, addIncome, cats, mode, setMode }) {
  return (
    <div>
      <SectionTitle
        title={mode === "income" ? "Log money in" : "Log an expense"}
        sub={mode === "income"
          ? "Salary, a refund, a gift, a side gig — write down what came in and where from. The AI gives every value a quick reality check before it's written down."
          : "Quick entry — pick a category, enter the amount, done. The AI gives every value a quick reality check before it's written down."}
      />
      <div className="rise d1" style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
        <button onClick={() => setMode("expense")} style={modeBtn(mode === "expense")}>
          <TrendingDown size={16} /> spent money
        </button>
        <button onClick={() => setMode("income")} style={modeBtn(mode === "income")}>
          <TrendingUp size={16} /> made money
        </button>
      </div>
      {mode === "income"
        ? <IncomeForm addIncome={addIncome} />
        : <ExpenseForm addExpense={addExpense} cats={cats} />}
    </div>
  );
}

function modeBtn(selected) {
  return {
    display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, cursor: "pointer",
    padding: "9px 16px",
    borderRadius: selected ? "11px 8px 12px 9px" : "9px 12px 8px 11px",
    border: selected ? "1.5px solid transparent" : "1.5px dashed #C4BCA2",
    background: selected ? "#2A3B33" : "transparent",
    color: selected ? "#F1EEE4" : "#5C574B",
    transform: selected ? "rotate(-0.8deg)" : "none",
    boxShadow: selected ? "0 2px 4px rgba(35,50,42,.2)" : "none",
    transition: "transform .12s ease, background .12s ease"
  };
}

function ExpenseForm({ addExpense, cats }) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errs, setErrs] = useState({});
  const [savedNote, setSavedNote] = useState(null);

  const submit = async () => {
    if (checking) return;
    const amt = Number(amount);
    if (!amount || !(amt > 0) || !Number.isFinite(amt)) return;
    setChecking(true); setErrs({});
    const fields = [
      { name: "amount", label: "Expense amount", value: amount, kind: "money" },
      { name: "category", label: "Category", value: category, kind: "category" },
      { name: "date", label: "Date of the expense", value: date, kind: "date" }
    ];
    if (note.trim()) fields.push({ name: "note", label: "Note", value: note.trim(), kind: "text" });
    const saveIt = () => {
      addExpense({ id: uid(), amount: amt, category, date, note: note.trim() });
      setAmount(""); setNote("");
      setConfirm(true);
      setTimeout(() => setConfirm(false), 1800);
    };
    try {
      const { results } = await aiValidate(fields);
      const bad = Object.fromEntries(Object.entries(results).filter(([, r]) => r.verdict === "reject"));
      if (Object.keys(bad).length) { setErrs(bad); return; }
      saveIt();
    } catch (e) {
      // AI out of reach — the local sanity net still keeps impossible values out
      const localBad = localSanity(fields);
      if (Object.keys(localBad).length) { setErrs(localBad); return; }
      saveIt();
      setSavedNote(e.code === "quota" ? "Daily AI quota used — saved after the basic checks." : "AI unreachable — saved after the basic checks.");
      setTimeout(() => setSavedNote(null), 4200);
    } finally { setChecking(false); }
  };

  return (
    <Card className="rise d2" style={{ maxWidth: 520 }}>
        <div style={{ display: "grid", gap: 16 }}>
          <div>
            <NumField label="Amount" value={amount} onChange={setAmount} placeholder="0.00" />
            <AiFieldError err={errs.amount} />
          </div>
          <div>
            <div style={{ fontSize: 13.5, color: "#5C574B", fontWeight: 600, marginBottom: 8 }}>Category</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {cats.map((c) => (
                <button key={c} onClick={() => setCategory(c)} style={{
                  padding: "7px 13px", fontSize: 13.5, cursor: "pointer",
                  borderRadius: category === c ? "10px 13px 9px 12px" : "11px 8px 12px 9px",
                  border: category === c ? "1.5px solid transparent" : "1.5px dashed #C4BCA2",
                  background: category === c ? catColor(c) : "transparent",
                  color: category === c ? "#fff" : "#5C574B", fontWeight: 600,
                  transform: category === c ? "rotate(-1.2deg)" : "none",
                  boxShadow: category === c ? "0 2px 4px rgba(70,55,20,.18)" : "none",
                  transition: "transform .12s ease, background .12s ease"
                }}>{c}</button>
              ))}
            </div>
          </div>
          <label style={{ display: "block", fontSize: 13.5, color: "#5C574B", fontWeight: 600 }}>
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle()} />
          </label>
          <label style={{ display: "block", fontSize: 13.5, color: "#5C574B", fontWeight: 600 }}>
            Note (optional)
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. groceries at the market" style={inputStyle()} />
          </label>
          <div>
            <AiFieldError err={errs.note} />
            <AiFieldError err={errs.category} />
            <AiFieldError err={errs.date} />
          </div>
          <button onClick={submit} disabled={checking} style={{ ...btnStyle("primary"), opacity: checking ? 0.6 : 1 }}>
            {checking ? <><Loader2 className="spin" size={16} /> AI is checking…</>
              : confirm ? <><CheckCircle2 size={16} /> Added</>
              : <><PlusCircle size={16} /> Add expense</>}
          </button>
          {savedNote && <div className="fade-in" style={{ fontSize: 12.5, color: "#8A5B15" }}>{savedNote}</div>}
        </div>
      </Card>
  );
}

function IncomeForm({ addIncome }) {
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("");
  const [other, setOther] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errs, setErrs] = useState({});
  const [savedNote, setSavedNote] = useState(null);

  const submit = async () => {
    if (checking) return;
    const amt = Number(amount);
    if (!amount || !(amt > 0) || !Number.isFinite(amt)) return;
    const finalSource = source === "Other" ? other.trim() : source;
    if (!finalSource) {
      setErrs({ source: { reason: source === "Other" ? "write what the source is — even 'misc' works" : "pick where the money came from, or choose 'Other'", suggestion: "" } });
      return;
    }
    setChecking(true); setErrs({});
    const fields = [
      { name: "amount", label: "Money-in amount", value: amount, kind: "money" },
      { name: "source", label: "Where the money came from", value: finalSource, kind: "text" },
      { name: "date", label: "Date the money arrived", value: date, kind: "date" }
    ];
    if (note.trim()) fields.push({ name: "note", label: "Note", value: note.trim(), kind: "text" });
    const saveIt = () => {
      addIncome({ id: uid(), source: finalSource, amount: amt, date, note: note.trim() });
      setAmount(""); setNote(""); setOther(""); setSource("");
      setConfirm(true);
      setTimeout(() => setConfirm(false), 1800);
    };
    try {
      const { results } = await aiValidate(fields);
      const bad = Object.fromEntries(Object.entries(results).filter(([, r]) => r.verdict === "reject"));
      if (Object.keys(bad).length) { setErrs(bad); return; }
      saveIt();
    } catch (e) {
      // AI out of reach — the local sanity net still keeps impossible values out
      const localBad = localSanity(fields);
      if (Object.keys(localBad).length) { setErrs(localBad); return; }
      saveIt();
      setSavedNote(e.code === "quota" ? "Daily AI quota used — saved after the basic checks." : "AI unreachable — saved after the basic checks.");
      setTimeout(() => setSavedNote(null), 4200);
    } finally { setChecking(false); }
  };

  return (
    <Card className="rise d2" style={{ maxWidth: 520 }}>
      <div style={{ display: "grid", gap: 16 }}>
        <div>
          <NumField label="Amount" value={amount} onChange={setAmount} placeholder="0.00" />
          <AiFieldError err={errs.amount} />
        </div>
        <div>
          <div style={{ fontSize: 13.5, color: "#5C574B", fontWeight: 600, marginBottom: 8 }}>Where did it come from?</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SOURCES.map((s) => (
              <button key={s} onClick={() => setSource(s)} style={chipStyle(source === s, "#3F6E52")}>{s}</button>
            ))}
          </div>
          {source === "Other" && (
            <input type="text" value={other} onChange={(e) => setOther(e.target.value)} autoFocus
              placeholder="what's the source? e.g. sold my old bike" className="fade-in" style={inputStyle()} />
          )}
          <AiFieldError err={errs.source} />
        </div>
        <label style={{ display: "block", fontSize: 13.5, color: "#5C574B", fontWeight: 600 }}>
          Date received
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle()} />
        </label>
        <label style={{ display: "block", fontSize: 13.5, color: "#5C574B", fontWeight: 600 }}>
          Note (optional)
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. september paycheck" style={inputStyle()} />
        </label>
        <div>
          <AiFieldError err={errs.note} />
          <AiFieldError err={errs.date} />
        </div>
        <button onClick={submit} disabled={checking} style={{ ...btnStyle("primary"), opacity: checking ? 0.6 : 1 }}>
          {checking ? <><Loader2 className="spin" size={16} /> AI is checking…</>
            : confirm ? <><CheckCircle2 size={16} /> Logged</>
            : <><TrendingUp size={16} /> Log money in</>}
        </button>
        {savedNote && <div className="fade-in" style={{ fontSize: 12.5, color: "#8A5B15" }}>{savedNote}</div>}
      </div>
    </Card>
  );
}

function Analysis({ expenses, goals, settings, income }) {
  const monthExp = useMemo(() => getMonthExpenses(expenses), [expenses]);
  const totals = categoryTotals(monthExp);
  const pieData = Object.entries(totals).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value }));

  const days = daysInMonth(new Date());
  const now = new Date();
  const dailyMap = {};
  for (let i = 1; i <= days; i++) dailyMap[i] = 0;
  monthExp.forEach((e) => { const d = new Date(e.date + "T00:00:00").getDate(); dailyMap[d] += Number(e.amount); });
  let cumulative = 0;
  const lineData = Object.entries(dailyMap).map(([d, v]) => {
    cumulative += v;
    return { day: d, cumulative: Math.round(cumulative), spend: Math.round(v) };
  }).filter((row) => Number(row.day) <= now.getDate());

  const trends = detectTrends(expenses, income);
  const narrow = useMedia("(max-width: 880px)");
  const review = useAiReview(expenses, goals, settings, income);
  const cap = (k) => (review.state === "ok" ? review.data?.captions?.[k] : null) || null;
  const spotted = review.state === "ok" && review.data?.notes?.length ? review.data.notes : trends;
  const capStyle = { fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#8A8375", margin: "-4px 0 8px" };

  return (
    <div>
      <SectionTitle title="Spending patterns" sub={monthLabel(new Date())} />
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 18, marginBottom: 18 }}>
        <Card className="rise d1">
          <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>by category</div>
          {cap("category") && <div className="fade-in" style={capStyle}>{cap("category")}</div>}
          {pieData.length === 0 ? <div style={{ color: "#8A8375", fontSize: 14 }}>No data yet this month.</div> : (
            <ResponsiveContainer width="100%" height={narrow ? 270 : 230}>
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={narrow ? 42 : 55} outerRadius={narrow ? 70 : 90} paddingAngle={2}>
                  {pieData.map((d, i) => <Cell key={i} fill={catColor(d.name)} />)}
                </Pie>
                <Tooltip formatter={(v) => fmt(v)} />
                <Legend layout={narrow ? "horizontal" : "vertical"} verticalAlign={narrow ? "bottom" : "middle"} align={narrow ? "center" : "right"} wrapperStyle={{ fontSize: 12.5 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card className="rise d2">
          <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>month so far</div>
          {cap("trend") && <div className="fade-in" style={{ ...capStyle, marginTop: -4, marginBottom: 0 }}>{cap("trend")}</div>}
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={lineData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5DFCB" />
              <XAxis dataKey="day" fontSize={11} tick={{ fill: "#8A8375" }} />
              <YAxis fontSize={11} tick={{ fill: "#8A8375" }} tickFormatter={(v) => `$${v}`} />
              <Tooltip formatter={(v) => fmt(v)} labelFormatter={(l) => `Day ${l}`} />
              <Line type="monotone" dataKey="cumulative" stroke="#B8863B" strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card className="rise d3" style={{ marginBottom: 18 }}>
        <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>day by day</div>
        {cap("daily") && <div className="fade-in" style={{ ...capStyle, marginTop: -4, marginBottom: 0 }}>{cap("daily")}</div>}
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={lineData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E5DFCB" />
            <XAxis dataKey="day" fontSize={11} tick={{ fill: "#8A8375" }} />
            <YAxis fontSize={11} tick={{ fill: "#8A8375" }} tickFormatter={(v) => `$${v}`} />
            <Tooltip formatter={(v) => fmt(v)} labelFormatter={(l) => `Day ${l}`} />
            <Bar dataKey="spend" fill="#4C6B72" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <Card className="rise d4">
        <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#7A6B4A", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>
          {review.state === "ok" && review.data?.notes?.length ? "patterns the AI spotted" : "patterns I spotted"}
        </div>
        {spotted.map((t, i) => (
          <div key={i} style={{ display: "flex", gap: 10, padding: "10px 0", borderBottom: i < spotted.length - 1 ? "1px dotted #CFC7AC" : "none" }}>
            <TrendingUp size={16} color="#B8863B" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 14, color: "#20302B", fontWeight: 600 }}>{t.title}</div>
              <div style={{ fontSize: 13, color: "#5C574B", marginTop: 2 }}>{t.detail}</div>
            </div>
          </div>
        ))}
        {(review.state === "quota" || review.state === "offline") && (
          <div style={{ fontSize: 12.5, color: "#8A8375", marginTop: 8 }}>
            {review.state === "quota" ? "The AI's daily requests are used up — these are the built-in patterns." : "The AI is unreachable right now — these are the built-in patterns."}
          </div>
        )}
      </Card>
    </div>
  );
}

function Goals({ goals, addGoal, updateGoal, removeGoal }) {
  const [form, setForm] = useState({ name: "", targetAmount: "", savedAmount: "", deadline: "", monthlyContribution: "" });
  const [showForm, setShowForm] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errs, setErrs] = useState({});
  const [contribErr, setContribErr] = useState(null);
  const narrow = useMedia("(max-width: 880px)");
  const phone = useMedia("(max-width: 700px)");

  const commit = () => {
    addGoal({
      id: uid(), name: form.name, targetAmount: Number(form.targetAmount),
      savedAmount: Number(form.savedAmount) || 0, deadline: form.deadline,
      monthlyContribution: Number(form.monthlyContribution) || 0
    });
    setForm({ name: "", targetAmount: "", savedAmount: "", deadline: "", monthlyContribution: "" });
    setShowForm(false);
  };

  const submit = async () => {
    if (checking || !form.name || !form.targetAmount || !form.deadline) return;
    setChecking(true); setErrs({});
    const fields = [
      { name: "name", label: "Goal name", value: form.name, kind: "text" },
      { name: "targetAmount", label: `Target amount for "${form.name}"`, value: String(form.targetAmount), kind: "money" },
      { name: "deadline", label: `Target date for "${form.name}"`, value: form.deadline, kind: "date" }
    ];
    if (String(form.savedAmount).trim() !== "") fields.push({ name: "savedAmount", label: "Already saved toward the goal", value: String(form.savedAmount), kind: "money" });
    if (String(form.monthlyContribution).trim() !== "") fields.push({ name: "monthlyContribution", label: "Monthly contribution", value: String(form.monthlyContribution), kind: "monthly-money" });
    try {
      const { results } = await aiValidate(fields);
      const bad = Object.fromEntries(Object.entries(results).filter(([, r]) => r.verdict === "reject"));
      if (Object.keys(bad).length) { setErrs(bad); return; }
      commit();
    } catch {
      const localBad = localSanity(fields);
      if (Object.keys(localBad).length) { setErrs(localBad); return; }
      commit(); // AI out of reach — the basic checks (required fields) already passed
    } finally { setChecking(false); }
  };

  const checkContribution = async (g) => {
    const v = Number(g.monthlyContribution);
    if (!Number.isFinite(v) || v <= 0) return;
    try {
      const { results } = await aiValidate([{ name: "v", label: `Monthly contribution for "${g.name}"`, value: String(v), kind: "monthly-money" }]);
      if (results.v?.verdict === "reject") setContribErr({ id: g.id, ...results.v });
    } catch { /* inline tweak — low stakes */ }
  };

  return (
    <div>
      <SectionTitle title="Goals" sub="Set a target and see, month to month, whether you're on pace to hit it." />
      <div style={{ display: "grid", gap: 16 }}>
        {goals.map((g) => {
          const s = computeGoalStatus(g);
          return (
            <Card key={g.id} className="rise">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <div style={{ fontFamily: "'Fraunces', serif", fontSize: 19, color: "#20302B", fontWeight: 600 }}>{g.name}</div>
                  <div style={{ fontSize: 13.5, color: "#5C574B", marginTop: 3 }}>
                    {fmt(g.savedAmount)} of {fmt(g.targetAmount)} · by {g.deadline}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
                  <ToneBadge tone={s.onTrack ? "low" : "high"}>
                    {s.onTrack ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    {s.onTrack ? "On track" : "At risk"}
                  </ToneBadge>
                  <button onClick={() => removeGoal(g.id)} style={iconBtnStyle}><Trash2 size={15} /></button>
                </div>
              </div>
              <div style={{ height: 9, background: "#EDE7D4", borderRadius: "4px 5px 4px 5px", marginTop: 14, overflow: "hidden", boxShadow: "inset 0 1px 2px rgba(70,55,20,.12)" }}>
                <div style={{ height: "100%", width: `${s.pct}%`, background: "#3F6E52", borderRadius: "4px 5px 4px 5px" }} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: phone ? "1fr" : "1fr 1fr 1fr", gap: 12, marginTop: 14, fontSize: 13.5 }}>
                <div><div style={{ fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#7A6B4A", fontWeight: 600 }}>needed / month</div><div style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#20302B" }}>{fmt(s.requiredMonthly)}</div></div>
                <div><div style={{ fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#7A6B4A", fontWeight: 600 }}>putting in / month</div>
                  <input type="number" value={g.monthlyContribution} onChange={(e) => { updateGoal(g.id, { monthlyContribution: Number(e.target.value) }); setContribErr(null); }}
                    onBlur={() => checkContribution(g)}
                    style={{ ...inputStyle(), marginTop: 2, padding: "5px 8px", fontFamily: "'IBM Plex Mono', monospace" }} />
                  {contribErr && contribErr.id === g.id && <AiFieldError err={contribErr} />}
                </div>
                <div><div style={{ fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#7A6B4A", fontWeight: 600 }}>months left</div><div style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#20302B" }}>{s.monthsLeft.toFixed(1)}</div></div>
              </div>
              {!s.onTrack && (
                <div className="sticky" style={{ marginTop: 14, fontSize: 13.5, color: "#7A4A12", padding: "10px 13px" }}>
                  At {fmt(g.monthlyContribution)}/month you'll fall short by {fmt(s.requiredMonthly - g.monthlyContribution)}/month — raise the contribution or push the deadline.
                </div>
              )}
            </Card>
          );
        })}

        {!showForm ? (
          <button onClick={() => setShowForm(true)} style={{ ...btnStyle("outline"), width: "fit-content" }}><PlusCircle size={16} /> New goal</button>
        ) : (
          <Card className="rise d1">
            <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 14 }}>
              <div>
                <label style={labelStyle()}>Goal name
                  <input style={inputStyle()} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Emergency fund" />
                </label>
                <AiFieldError err={errs.name} />
              </div>
              <div>
                <label style={labelStyle()}>Target amount
                  <input type="number" style={inputStyle()} value={form.targetAmount} onChange={(e) => setForm({ ...form, targetAmount: e.target.value })} />
                </label>
                <AiFieldError err={errs.targetAmount} />
              </div>
              <div>
                <label style={labelStyle()}>Already saved
                  <input type="number" style={inputStyle()} value={form.savedAmount} onChange={(e) => setForm({ ...form, savedAmount: e.target.value })} />
                </label>
                <AiFieldError err={errs.savedAmount} />
              </div>
              <div>
                <label style={labelStyle()}>Target date
                  <input type="date" style={inputStyle()} value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
                </label>
                <AiFieldError err={errs.deadline} />
              </div>
              <div>
                <label style={labelStyle()}>Monthly contribution
                  <input type="number" style={inputStyle()} value={form.monthlyContribution} onChange={(e) => setForm({ ...form, monthlyContribution: e.target.value })} />
                </label>
                <AiFieldError err={errs.monthlyContribution} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={submit} disabled={checking} style={{ ...btnStyle("primary"), opacity: checking ? 0.6 : 1 }}>
                {checking ? <><Loader2 className="spin" size={15} /> AI is checking…</> : "Save goal"}
              </button>
              <button onClick={() => setShowForm(false)} style={btnStyle("ghost")}>Cancel</button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

const TONE_BAR = { low: "#4E7A58", moderate: "#C08A2E", high: "#B45A44", over: "#8C3323", unset: "#9A937F" };

function chipStyle(selected, selectedBg) {
  return {
    padding: "6px 12px", fontSize: 13, cursor: "pointer",
    borderRadius: selected ? "9px 12px 10px 12px" : "12px 8px 11px 9px",
    border: selected ? "1.5px solid transparent" : "1.5px dashed #C4BCA2",
    background: selected ? selectedBg : "transparent",
    color: selected ? "#fff" : "#5C574B", fontWeight: 600,
    transform: selected ? "rotate(-1.2deg)" : "none",
    boxShadow: selected ? "0 2px 4px rgba(70,55,20,.18)" : "none",
    transition: "transform .12s ease, background .12s ease"
  };
}

function BuyAnalysis({ expenses, goals, settings, income, cats }) {
  const [item, setItem] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Shopping");
  const [want, setWant] = useState(3);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(null);
  const narrow = useMedia("(max-width: 880px)");

  const clearStale = () => { setResult(null); setInvalid(null); };

  const analyze = async () => {
    if (busy) return;
    const amt = Number(amount);
    if (!amount || !(amt > 0) || !Number.isFinite(amt)) return;
    setBusy(true); clearStale();
    // local engine computes the exact money facts; the AI supplies the judgment
    const local = analyzePurchase({ amount: amt, category, item, want }, expenses, goals, settings);
    const moneyIn = sum(getMonthExpenses(income || []), "amount");
    try {
      const ai = await aiWorthIt({
        item: (item || "").trim() || category,
        category,
        amount: amt,
        want,
        labels: ["budget fit", "this month's pace", `room in ${category}`, "goal impact", "hours of work", "how much you want it"],
        computed: {
          remainingBudget: r2(local.remainingBudget),
          daysLeft: local.daysLeft,
          pctOfRemaining: local.pctOfRemaining === null ? null : Math.round(local.pctOfRemaining * 10) / 10,
          hoursOfWork: local.hoursOfWork === null ? null : Math.round(local.hoursOfWork * 10) / 10,
          catSpent: r2(local.catSpent),
          catBudget: r2(local.catBudget),
          dailyAllowance: local.noBudget ? null : r2(Math.max(0, local.remainingBudget) / local.daysLeft),
          monthlyPacePct: Math.round(local.risk.pct),
          goalImpacts: local.goalImpacts.map((g) => ({ name: g.name, delayDays: g.delayDays == null ? null : Math.round(g.delayDays) })),
          noBudget: local.noBudget,
          moneyIn: r2(moneyIn)
        }
      });
      if (ai.invalid) setInvalid(ai);
      else setResult({ ...local, score: ai.score, verdict: ai.verdict, tone: ai.tone, headline: ai.headline, advice: ai.advice, factors: ai.factors, engine: "ai", cached: ai.cached });
    } catch (e) {
      const localBad = localSanity([{ name: "amount", label: "Cost", value: String(amt), kind: "money" }]);
      if (localBad.amount) { setInvalid(localBad.amount); return; }
      setResult({
        ...local,
        engine: "local",
        engineNote: e.code === "quota"
          ? "The AI's " + AI_LIMIT + " daily requests are used up — this is the built-in estimate."
          : e.code === "auth"
            ? e.message + " Showing the built-in estimate meanwhile."
            : "The AI couldn't be reached — this is the built-in estimate."
      });
    } finally { setBusy(false); }
  };

  return (
    <div>
      <SectionTitle title="Should I buy this?" sub="Tell me what it is, what it costs and how badly you want it — I'll weigh it against your money and give it to you straight." />
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1.2fr", gap: 18 }}>
        <Card className="rise d1" style={{ height: "fit-content" }}>
          <div className="rise d1" style={{ display: "grid", gap: 14 }}>
            <label style={labelStyle()}>What is it?
              <input style={inputStyle()} value={item} onChange={(e) => { clearStale(); setItem(e.target.value); }} placeholder="e.g. wireless headphones" />
            </label>
            <NumField label="Cost" value={amount} onChange={(v) => { clearStale(); setAmount(v); }} />
            <div>
              <div style={{ fontSize: 13.5, color: "#5C574B", fontWeight: 600, marginBottom: 8 }}>Category</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {cats.map((c) => (
                  <button key={c} onClick={() => { clearStale(); setCategory(c); }} style={chipStyle(category === c, catColor(c))}>{c}</button>
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 13.5, color: "#5C574B", fontWeight: 600, marginBottom: 8 }}>How much do you want it?</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {WANT_LEVELS.map((w) => (
                  <button key={w.v} onClick={() => { clearStale(); setWant(w.v); }} style={chipStyle(want === w.v, "#B8863B")}>{w.label}</button>
                ))}
              </div>
              <div style={{ fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#8A8375", marginTop: 8, transform: "rotate(-0.6deg)", width: "fit-content" }}>
                be honest — this changes the answer
              </div>
            </div>
            <button onClick={analyze} disabled={busy || !(Number(amount) > 0)} style={{
              ...btnStyle("primary"), width: "100%", justifyContent: "center", marginTop: 2,
              opacity: busy || !(Number(amount) > 0) ? 0.55 : 1
            }}>
              {busy ? <><Loader2 className="spin" size={15} /> weighing it…</> : <><TrendingUp size={15} /> Weigh it for me</>}
            </button>
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 14.5, color: "#8A8375", marginTop: 8, textAlign: "center" }}>
              one AI request per check — identical inputs come back free from the cache
            </div>
          </div>
        </Card>

        <div>
          {!result && !busy && !invalid && (
            <Card className="rise d2" style={{ color: "#8A8375", textAlign: "center", padding: narrow ? "30px 16px" : 40 }}>
              <Info size={22} style={{ marginBottom: 8 }} />
              <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18 }}>Type the thing, the price, and how much you want it — then let the AI do the thinking.</div>
            </Card>
          )}
          {busy && (
            <Card className="fade-in" style={{ color: "#7A6B4A", textAlign: "center", padding: narrow ? "30px 16px" : 40 }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <Loader2 className="spin" size={22} />
                <div className="blink" style={{ fontFamily: "'Caveat', cursive", fontSize: 18 }}>the AI is weighing it… usually a few seconds</div>
              </div>
            </Card>
          )}
          {invalid && (
            <Card className="fade-in">
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <AlertTriangle size={18} color="#8C3323" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontFamily: "'Fraunces', serif", fontSize: 17, color: "#8C3323", fontWeight: 600 }}>The AI flagged those inputs</div>
                  <div style={{ fontSize: 14, color: "#20302B", marginTop: 6 }}>{invalid.reason}</div>
                  {invalid.suggestion && <div style={{ fontSize: 13.5, color: "#5C574B", marginTop: 4 }}>Try: {invalid.suggestion}</div>}
                </div>
              </div>
            </Card>
          )}
          {result && (
            <Card className="fade-in">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
                <div>
                  <div style={{ fontFamily: "'Fraunces', serif", fontSize: 22, color: "#20302B", overflowWrap: "anywhere" }}>{item || "This purchase"}</div>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 15, color: "#5C574B" }}>{fmt2(result.amt)}</div>
                </div>
                <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <ToneBadge tone={result.tone}>{result.verdict}</ToneBadge>
                  <span style={{
                    fontSize: 11, fontWeight: 700, letterSpacing: 0.4, padding: "3px 8px", transform: "rotate(0.7deg)",
                    color: result.engine === "ai" ? "#2E5A3F" : "#8A5B15",
                    background: result.engine === "ai" ? "#EAF1E9" : "#FBF0DD",
                    border: `1px solid ${result.engine === "ai" ? "#BFD8C3" : "#EAD2A0"}`,
                    borderRadius: "8px 10px 9px 10px"
                  }}>{result.engine === "ai" ? "AI advice" : "offline estimate"}</span>
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                  <span style={{ fontFamily: "'Caveat', cursive", fontSize: 16.5, color: "#7A6B4A", fontWeight: 600 }}>worth-it score</span>
                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 14, color: "#5C574B" }}>{result.score} / 100</span>
                </div>
                <div style={{ height: 10, background: "#E9E3D0", borderRadius: "6px 8px 7px 8px", overflow: "hidden" }}>
                  <div style={{
                    width: `${Math.max(3, result.score)}%`, height: "100%",
                    background: TONE_BAR[result.tone] || TONE_BAR.unset,
                    borderRadius: "6px 8px 7px 8px", transition: "width .45s ease, background .3s ease"
                  }} />
                </div>
              </div>

              <div className="sticky" style={{ padding: "13px 16px 11px", marginBottom: 16 }}>
                <div style={{ fontFamily: "'Caveat', cursive", fontSize: 16, color: "#8A6B2E", fontWeight: 700, transform: "rotate(-0.8deg)", width: "fit-content", marginBottom: 2 }}>the bottom line</div>
                <div style={{ fontFamily: "'Fraunces', serif", fontSize: 16, color: "#3E3325", lineHeight: 1.45 }}>{result.headline}</div>
              </div>

              {result.engine === "local" && result.engineNote && (
                <div style={{ fontSize: 12.5, color: "#8A8375", marginBottom: 12 }}>{result.engineNote}</div>
              )}
              {result.engine === "ai" && result.cached && (
                <div style={{ fontSize: 12.5, color: "#8A8375", marginBottom: 12 }}>Same inputs as an earlier check — pulled from today's cache, no request spent.</div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
                {result.pctOfRemaining !== null && (
                  <MetricBox label="Share of budget left" value={`${Math.round(result.pctOfRemaining)}%`} sub={`of ${fmt(result.remainingBudget)} remaining`} />
                )}
                {result.hoursOfWork !== null && (
                  <MetricBox label="Work hours" value={result.hoursOfWork.toFixed(1)} sub="at your set wage" />
                )}
                <MetricBox label={`${category} spent so far`} value={fmt(result.catSpent)} sub={result.catBudget ? `of ${fmt(result.catBudget)} line` : "this month"} />
                {result.worstGoalDelay && result.worstGoalDelay.delayDays && (
                  <MetricBox label={`Delays "${result.worstGoalDelay.name}"`} value={`${Math.round(result.worstGoalDelay.delayDays)} days`} sub="at current contribution" />
                )}
              </div>

              <div style={{ borderTop: "1px dotted #CFC7AC", paddingTop: 14, marginBottom: 14 }}>
                <div style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#7A6B4A", fontWeight: 600, marginBottom: 6 }}>the advice</div>
                {result.advice.map((a, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, fontSize: 14, color: "#20302B", marginBottom: 7, lineHeight: 1.5 }}>
                    <Lightbulb size={15} color="#B8863B" style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>{a}</span>
                  </div>
                ))}
              </div>

              <div style={{ borderTop: "1px dotted #CFC7AC", paddingTop: 14 }}>
                <div style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#7A6B4A", fontWeight: 600, marginBottom: 8 }}>how I weighed it</div>
                {result.factors.map((f) => (
                  <div key={f.label} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                    <span style={{ width: narrow ? 128 : 150, fontSize: 13, color: "#5C574B", flexShrink: 0, overflowWrap: "anywhere" }} title={f.note || undefined}>{f.label}</span>
                    <div style={{ flex: 1, height: 7, background: "#E9E3D0", borderRadius: 5, overflow: "hidden" }}>
                      <div style={{
                        width: `${Math.max(4, Math.round(f.v * 100))}%`, height: "100%",
                        background: f.v >= 0.75 ? "#4E7A58" : f.v >= 0.45 ? "#C08A2E" : "#B45A44",
                        borderRadius: 5, transition: "width .3s ease"
                      }} />
                    </div>
                    <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5, color: "#8A8375", width: 26, textAlign: "right", flexShrink: 0 }}>{Math.round(f.v * 100)}</span>
                  </div>
                ))}
              </div>

              {result.goalImpacts.length > 0 && (
                <div style={{ marginTop: 14, borderTop: "1px dotted #CFC7AC", paddingTop: 12 }}>
                  <div style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#7A6B4A", fontWeight: 600, marginBottom: 6 }}>impact on each goal</div>
                  {result.goalImpacts.map((g) => (
                    <div key={g.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "5px 0", color: "#5C574B" }}>
                      <span>{g.name}</span>
                      <span>{g.delayDays ? `+${Math.round(g.delayDays)} days` : "no contribution set"}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricBox({ label, value, sub }) {
  return (
    <div className="scrap" style={{ background: "#F4F0E2", border: "1px solid #E4DCC4", borderRadius: "9px 6px 10px 7px", padding: "10px 14px" }}>
      <div style={{ fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#7A6B4A", fontWeight: 600, lineHeight: 1 }}>{label}</div>
      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 19, color: "#20302B", marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "#8A8375", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function InsightsView({ expenses, goals, settings, income }) {
  const review = useAiReview(expenses, goals, settings, income);
  const trends = useMemo(() => detectTrends(expenses, income), [expenses, income]);
  const aiNotes = review.state === "ok" ? (review.data?.notes || []) : null;
  const sevBadge = (s) => (s === "high" ? "worth attention" : s === "moderate" ? "keep an eye" : "fyi");
  const sevTone = (s) => (s === "high" ? "high" : s === "moderate" ? "moderate" : "low");

  return (
    <div>
      <SectionTitle title="Insights" sub="The AI reads your ledger and tells you what it sees. The more you write down, the sharper it gets." />
      {expenses.length === 0 && (
        <Card style={{ color: "#8A8375", textAlign: "center", padding: 40 }}>
          <Info size={22} style={{ marginBottom: 8 }} />
          <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18 }}>Nothing logged yet — the AI needs something to read.</div>
        </Card>
      )}
      {expenses.length > 0 && review.state === "loading" && (
        <Card style={{ marginBottom: 14 }}>
          <AiBusyLine text="the AI is reading your ledger…" />
        </Card>
      )}
      {expenses.length > 0 && (review.state === "quota" || review.state === "offline") && (
        <div style={{ marginBottom: 14 }}><AiQuotaNote state={review.state} /></div>
      )}
      {expenses.length > 0 && aiNotes && (
        <div className="rise d1" style={{ display: "grid", gap: 14 }}>
          {review.data.summary && (
            <Card className="fade-in">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6, marginBottom: 5 }}>
                <span style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#8A6B2E", fontWeight: 700, transform: "rotate(-0.8deg)", width: "fit-content" }}>the month, in the AI's words</span>
                {review.cached && <span style={{ fontSize: 11.5, color: "#8A8375" }}>from earlier today</span>}
              </div>
              <div style={{ fontFamily: "'Fraunces', serif", fontSize: 15.5, color: "#3E3325", lineHeight: 1.55 }}>{review.data.summary}</div>
            </Card>
          )}
          {aiNotes.map((t, i) => (
            <Card key={i} className="fade-in">
              <div style={{ display: "flex", gap: 12 }}>
                <TrendingUp size={20} color="#B8863B" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ fontFamily: "'Fraunces', serif", fontSize: 17, color: "#20302B", fontWeight: 600 }}>{t.title}</div>
                    <ToneBadge tone={sevTone(t.severity)}>{sevBadge(t.severity)}</ToneBadge>
                  </div>
                  <div style={{ fontSize: 14, color: "#5C574B", marginTop: 4 }}>{t.detail}</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {expenses.length > 0 && !aiNotes && review.state !== "loading" && (
        <div className="rise d1" style={{ display: "grid", gap: 14 }}>
          {trends.map((t, i) => (
            <Card key={i}>
              <div style={{ display: "flex", gap: 12 }}>
                <TrendingUp size={20} color="#B8863B" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontFamily: "'Fraunces', serif", fontSize: 17, color: "#20302B", fontWeight: 600 }}>{t.title}</div>
                  <div style={{ fontSize: 14, color: "#5C574B", marginTop: 4 }}>{t.detail}</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AiPanel() {
  const [cfg, setCfg] = useState(() => aiGetConfig());
  const [usage, setUsage] = useState(() => aiUsage());
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setUsage(aiUsage()), 6000);
    return () => clearInterval(t);
  }, []);

  const used = usage.count;
  const pct = Math.min(100, (used / AI_LIMIT) * 100);

  return (
    <Card className="rise d2" style={{ maxWidth: 520, marginTop: 16 }}>
      <div style={{ fontFamily: "'Caveat', cursive", fontSize: 19, color: "#8A6B2E", fontWeight: 700, transform: "rotate(-0.8deg)", width: "fit-content" }}>the AI brain</div>
      <div style={{ fontSize: 13.5, color: "#5C574B", marginTop: 4 }}>
        Every value you enter is sent to an AI for a reality check, and the analysis, captions and insights are its work too. It's allowed {AI_LIMIT} requests a day — this ledger counts every one and stops asking when it hits the cap.
      </div>

      <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#5C574B", marginBottom: 6 }}>
          <span>requests today</span>
          <span style={{ fontFamily: "'IBM Plex Mono', monospace" }}>{used} / {AI_LIMIT}</span>
        </div>
        <div style={{ height: 9, background: "#EDE7D4", borderRadius: "4px 5px 4px 5px", overflow: "hidden", boxShadow: "inset 0 1px 2px rgba(70,55,20,.12)" }}>
          <div style={{ height: "100%", width: `${pct}%`, background: pct >= 100 ? "#A23E34" : pct >= 70 ? "#C08A2E" : "#3F6E52", borderRadius: "4px 5px 4px 5px", transition: "width .4s" }} />
        </div>
        <div style={{ fontSize: 12, color: "#8A8375", marginTop: 5 }}>resets at midnight UTC · identical repeat checks come free from the cache</div>
      </div>

      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        <label style={labelStyle()}>Model
          <input list="ai-models" style={{ ...inputStyle(), fontFamily: "'IBM Plex Mono', monospace", fontSize: 13 }} value={cfg.model}
            onChange={(e) => setCfg({ ...cfg, model: e.target.value })} />
          <datalist id="ai-models">
            {AI_MODEL_SUGGESTIONS.map((m) => <option key={m} value={m} />)}
          </datalist>
        </label>
        <label style={labelStyle()}>API key (OpenRouter)
          <input type="password" style={{ ...inputStyle(), fontFamily: "'IBM Plex Mono', monospace", fontSize: 13 }} value={cfg.key}
            onChange={(e) => setCfg({ ...cfg, key: e.target.value })} />
        </label>
        <button
          onClick={() => { aiSetConfig({ model: cfg.model.trim(), key: cfg.key.trim() }); setSaved(true); setTimeout(() => setSaved(false), 2000); }}
          style={{ ...btnStyle("outline"), width: "fit-content" }}>
          {saved ? <><CheckCircle2 size={15} /> Saved</> : "Save AI settings"}
        </button>
        <div style={{ fontSize: 12, color: "#8A8375" }}>
          No key is bundled with the app. Your key is stored in this browser only, but browser-side keys are visible to anyone using that browser. Ledger data sent for AI features goes to OpenRouter.
        </div>
      </div>
    </Card>
  );
}

function SettingsView({ settings, updateSettings, resetAll, onRedoSetup, cats, addCategory, removeCategory }) {
  const [local, setLocal] = useState(settings);
  const [checking, setChecking] = useState(false);
  const [errs, setErrs] = useState({});
  const [savedNote, setSavedNote] = useState(null);
  const [newCat, setNewCat] = useState("");
  const [catChecking, setCatChecking] = useState(false);
  const [catErr, setCatErr] = useState(null);
  useEffect(() => setLocal(settings), [settings]);

  const save = async () => {
    if (checking) return;
    setChecking(true); setErrs({});
    const fields = [];
    if (String(local.monthlyBudget ?? "").trim() !== "") fields.push({ name: "monthlyBudget", label: "Monthly budget", value: String(local.monthlyBudget), kind: "monthly-money" });
    if (String(local.monthlyIncome ?? "").trim() !== "") fields.push({ name: "monthlyIncome", label: "Monthly income", value: String(local.monthlyIncome), kind: "monthly-money" });
    if (String(local.hourlyWage ?? "").trim() !== "") fields.push({ name: "hourlyWage", label: "Hourly wage", value: String(local.hourlyWage), kind: "money" });
    Object.entries(local.categoryBudgets || {}).forEach(([c, v]) => {
      if (String(v ?? "").trim() !== "") fields.push({ name: "cat-" + c, label: `${c} category limit`, value: String(v), kind: "monthly-money" });
    });
    const commit = () => {
      updateSettings(local);
      setSavedNote("Saved — every number got the AI once-over.");
      setTimeout(() => setSavedNote(null), 2600);
    };
    try {
      if (fields.length) {
        const { results } = await aiValidate(fields);
        const bad = Object.fromEntries(Object.entries(results).filter(([, r]) => r.verdict === "reject"));
        if (Object.keys(bad).length) { setErrs(bad); return; }
      }
      commit();
    } catch (e) {
      const localBad = localSanity(fields);
      if (Object.keys(localBad).length) { setErrs(localBad); return; }
      commit();
      setSavedNote(e.code === "quota" ? "Saved — AI quota used up, basic checks only." : "Saved — AI unreachable, basic checks only.");
      setTimeout(() => setSavedNote(null), 3600);
    } finally { setChecking(false); }
  };

  const addCat = async () => {
    if (catChecking) return;
    const name = newCat.trim().replace(/\s+/g, " ");
    if (!name) return;
    if (name.length > 28) { setCatErr({ reason: "keep category names short — 28 characters max", suggestion: "" }); return; }
    if (cats.some((c) => c.toLowerCase() === name.toLowerCase())) { setCatErr({ reason: `"${name}" is already one of your categories`, suggestion: "" }); return; }
    setCatChecking(true); setCatErr(null);
    try {
      const { results } = await aiValidate([{ name: "cat", label: `New expense category name: "${name}"`, value: name, kind: "text" }]);
      if (results.cat?.verdict === "reject") { setCatErr(results.cat); return; }
      addCategory(name);
      setNewCat("");
    } catch {
      // AI unreachable or out of requests — the local checks above already passed
      addCategory(name);
      setNewCat("");
    } finally { setCatChecking(false); }
  };

  return (
    <div>
      <SectionTitle title="Settings" sub="These numbers drive the pace check and the 'should I buy this?' math — the AI double-checks each one when you save." />
      <Card className="rise d1" style={{ maxWidth: 520 }}>
        <div style={{ display: "grid", gap: 16 }}>
          <div>
            <NumField label="Monthly budget" value={local.monthlyBudget} onChange={(v) => setLocal({ ...local, monthlyBudget: v })} />
            <AiFieldError err={errs.monthlyBudget} />
          </div>
          <div>
            <NumField label="Monthly income (optional)" value={local.monthlyIncome} onChange={(v) => setLocal({ ...local, monthlyIncome: v })} />
            <AiFieldError err={errs.monthlyIncome} />
          </div>
          <div>
            <NumField label="Hourly wage (optional, refines 'hours of work')" value={local.hourlyWage} onChange={(v) => setLocal({ ...local, hourlyWage: v })} />
            <AiFieldError err={errs.hourlyWage} />
          </div>
          <div>
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#7A6B4A", fontWeight: 600, marginBottom: 2 }}>your categories</div>
            <div style={{ fontSize: 12.5, color: "#8A8375", marginBottom: 8 }}>
              Add your own — they show up everywhere you pick a category. Built-ins stay; removing a custom one keeps its old entries in your totals.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
              {cats.map((c) => (
                <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 6px 5px 11px", fontSize: 13, borderRadius: "10px 7px 11px 8px", border: "1px dashed #C4BCA2", color: "#3E3325", background: "#F6F2E6" }}>
                  <span style={{ width: 9, height: 9, borderRadius: 3, background: catColor(c), display: "inline-block", transform: "rotate(6deg)", flexShrink: 0 }} />
                  {c}
                  {!CATEGORIES.includes(c) && (
                    <button onClick={() => removeCategory(c)} style={{ ...iconBtnStyle, border: "none", padding: 3 }} aria-label={`remove ${c}`}><Trash2 size={12} /></button>
                  )}
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "flex-end" }}>
              <label style={{ ...labelStyle(), flex: 1 }}>Add a category
                <input style={inputStyle()} value={newCat} maxLength={40}
                  onChange={(e) => { setNewCat(e.target.value); setCatErr(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") addCat(); }}
                  placeholder="e.g. Pets, Coffee, Weddings" />
              </label>
              <button onClick={addCat} disabled={catChecking || !newCat.trim()} style={{ ...btnStyle("outline"), marginTop: 0, opacity: catChecking || !newCat.trim() ? 0.55 : 1, marginBottom: 2 }}>
                {catChecking ? <><Loader2 className="spin" size={14} /> checking…</> : <><PlusCircle size={14} /> Add</>}
              </button>
            </div>
            <AiFieldError err={catErr} />
          </div>
          <div>
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#7A6B4A", fontWeight: 600, marginBottom: 8 }}>category limits — optional</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {cats.map((c) => (
                <div key={c}>
                  <label style={{ fontSize: 13, color: "#5C574B" }}>
                    {c}
                    <input type="number" style={{ ...inputStyle(), padding: "6px 8px", marginTop: 3 }}
                      value={local.categoryBudgets?.[c] || ""}
                      onChange={(e) => setLocal({ ...local, categoryBudgets: { ...local.categoryBudgets, [c]: e.target.value } })} />
                  </label>
                  <AiFieldError err={errs["cat-" + c]} />
                </div>
              ))}
            </div>
          </div>
          <button onClick={save} disabled={checking} style={{ ...btnStyle("primary"), opacity: checking ? 0.6 : 1 }}>
            {checking ? <><Loader2 className="spin" size={15} /> AI is checking…</> : "Save settings"}
          </button>
          {savedNote && <div className="fade-in" style={{ fontSize: 12.5, color: "#8A5B15" }}>{savedNote}</div>}
          <button onClick={resetAll} style={{ ...btnStyle("ghost"), color: "#A23E34" }}>Reset all data</button>
          <button onClick={onRedoSetup} style={{ ...btnStyle("ghost"), color: "#5C574B" }}>Redo welcome setup</button>
        </div>
      </Card>
      <AiPanel />
    </div>
  );
}

/* ----------------------------- global styles (shared by app + onboarding) ----------------------------- */

const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&family=Fraunces:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap');
  * { box-sizing: border-box; }
  button:focus-visible, input:focus-visible { outline: 2px solid #B8863B; outline-offset: 1px; }
  ::selection { background: #EBDCA8; }
  ::-webkit-scrollbar { width: 10px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #CEC5A8; border-radius: 6px; border: 2px solid #EFEBE1; }
  .spin { animation: spin 1s linear infinite; }
  @keyframes spin { from { transform: rotate(0deg);} to { transform: rotate(360deg);} }
  input[type=number]::-webkit-inner-spin-button { opacity: 0.4; }
  button { -webkit-tap-highlight-color: transparent; }
  button:hover { filter: brightness(0.97); }
  button:active { transform: translateY(1px); }
  .paper-bg {
    background-color: #EFEBE1;
    background-image:
      radial-gradient(rgba(118,98,58,0.05) 1px, transparent 1.3px),
      radial-gradient(rgba(118,98,58,0.028) 1px, transparent 1.3px);
    background-size: 17px 17px, 23px 23px;
    background-position: 0 0, 9px 7px;
  }
  .sidebar-ink {
    background: linear-gradient(165deg, #263832 0%, #1E2B25 100%);
    box-shadow: inset -1px 0 0 rgba(0,0,0,.18);
  }
  .nav-btn:hover { transform: translateX(2px); }
  .card-hover { transition: transform .18s ease, box-shadow .18s ease; }
  .card-hover:hover {
    transform: translateY(-2px) rotate(-0.15deg);
    box-shadow: 1px 3px 6px rgba(60,48,20,.07), 3px 9px 20px rgba(60,48,20,.08);
  }
  .squiggle {
    height: 7px;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='90' height='7' viewBox='0 0 90 7'><path d='M1 4.5 Q 8 1.5 15 4 T 29 4 T 43 4 T 57 4 T 71 4 T 89 4' fill='none' stroke='%23B8863B' stroke-width='1.8' stroke-linecap='round' opacity='0.55'/></svg>");
    background-repeat: repeat-x;
    background-size: auto 6px;
  }
  .ledger-line { transition: border-color .15s ease; }
  .ledger-line:focus-within { border-bottom-color: #3A4C42; }
  .scrap:nth-child(odd) { transform: rotate(-0.5deg); }
  .scrap:nth-child(even) { transform: rotate(0.45deg); }
  .sticky {
    position: relative;
    background: #FBF1CC;
    border-radius: 2px 10px 3px 9px;
    box-shadow: 0 2px 3px rgba(90,65,10,.14);
  }
  .sticky::after {
    content: "";
    position: absolute;
    top: -9px; right: 20px;
    width: 54px; height: 17px;
    background: rgba(213,192,128,.38);
    transform: rotate(2.5deg);
    box-shadow: 0 1px 1px rgba(90,65,10,.08);
  }
  .fade-in { animation: fadeIn .3s ease; }
  @keyframes fadeIn { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
  .page-enter { animation: pageIn .34s cubic-bezier(.2,.8,.3,1) both; }
  @keyframes pageIn { from { opacity: 0; transform: translateY(13px); } to { opacity: 1; transform: none; } }
  /* staggered entrance for the pieces inside a page — 'backwards' fill so
     hover lifts keep working once the animation is done */
  .rise { animation: riseIn .48s cubic-bezier(.2,.8,.3,1) backwards; }
  @keyframes riseIn { from { opacity: 0; transform: translateY(15px); } to { opacity: 1; transform: translateY(0); } }
  .rise.d1 { animation-delay: .07s; }
  .rise.d2 { animation-delay: .14s; }
  .rise.d3 { animation-delay: .21s; }
  .rise.d4 { animation-delay: .28s; }
  .rise.d5 { animation-delay: .35s; }
  .blink { animation: blink 1.3s ease-in-out infinite; }
  @keyframes blink { 0%, 100% { opacity: .45; } 50% { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) {
    .page-enter, .fade-in, .blink, .rise { animation: none; }
    .card-hover, .nav-btn { transition: none; }
  }
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; }
  @media (max-width: 700px) {
    input, select, textarea { font-size: 16px !important; }
    .card-hover:hover { transform: none; }
    .nav-btn:hover { transform: none; }
    button:hover { filter: none; }
  }
`;

/* ----------------------------- onboarding ----------------------------- */

function Onboarding({ firstRun, initialBudget, initialExpenses, onDone, cats }) {
  const now = new Date();
  const pad2 = (x) => String(x).padStart(2, "0");
  const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const monthStartStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`;
  const prettyDate = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const dayN = now.getDate();
  const dayTotal = daysInMonth(now);
  const daysLeft = dayTotal - dayN + 1;

  const phone = useMedia("(max-width: 700px)");
  const [step, setStep] = useState(1);
  const [budget, setBudget] = useState(initialBudget ? String(initialBudget) : "");
  const [entries, setEntries] = useState(() => (initialExpenses || []).map((e) => ({ ...e })));
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [date, setDate] = useState(todayStr);
  const [note, setNote] = useState("");
  const [checking, setChecking] = useState(false);
  const [budgetErr, setBudgetErr] = useState(null);
  const [aiNote, setAiNote] = useState(null);
  const [checkingEntries, setCheckingEntries] = useState(false);
  const [entryErrs, setEntryErrs] = useState({});
  const [finishNote, setFinishNote] = useState(null);

  const budgetNum = Number(budget) || 0;
  const dailyAllowance = budgetNum > 0 ? budgetNum / daysLeft : 0;
  const total = sum(entries, "amount");

  const addEntry = () => {
    const amt = Number(amount);
    if (!amt || amt <= 0 || !Number.isFinite(amt)) return;
    setEntries((prev) => [...prev, { id: uid(), amount: amt, category, date: date || todayStr, note: note.trim() }]);
    setAmount(""); setNote(""); setCategory("Food"); setDate(todayStr);
  };

  const nextStep = async () => {
    if (checking || !(budgetNum > 0)) return;
    if (!Number.isFinite(budgetNum)) {
      setBudgetErr({ reason: "that number is beyond anything a bank could count — try a normal amount", suggestion: "" });
      return;
    }
    setChecking(true); setBudgetErr(null); setAiNote(null);
    try {
      const { results } = await aiValidate(
        [{ name: "budget", label: "Total monthly budget", value: budget, kind: "monthly-money" }],
        { month: monthLabel(now), daysLeft }
      );
      if (results.budget?.verdict === "reject") setBudgetErr(results.budget);
      else setStep(2);
    } catch (e) {
      const localBad = localSanity([{ name: "budget", label: "Total monthly budget", value: budget, kind: "monthly-money" }]);
      if (localBad.budget) { setBudgetErr(localBad.budget); return; }
      setAiNote(e.code === "quota" ? "The AI's daily requests are used up — moving on with the basic check." : "Couldn't reach the AI — moving on with the basic check.");
      setStep(2);
    } finally { setChecking(false); }
  };

  const finish = async () => {
    if (checkingEntries) return;
    setCheckingEntries(true); setEntryErrs({}); setFinishNote(null);
    const fields = [];
    entries.forEach((e) => {
      fields.push({ name: e.id, label: `Amount for "${e.note || e.category}"`, value: String(e.amount), kind: "money" });
      if (e.note) fields.push({ name: e.id + ":note", label: "Note text", value: e.note, kind: "text" });
    });
    const done = () => onDone({ budget: budgetNum, expenses: entries });
    try {
      if (fields.length) {
        const { results } = await aiValidate(fields, { month: monthLabel(now) });
        const errs = {};
        let bad = false;
        Object.entries(results).forEach(([name, r]) => {
          if (r.verdict === "reject") { bad = true; errs[name.split(":")[0]] = r; }
        });
        if (bad) { setEntryErrs(errs); return; }
      }
      done();
    } catch (e) {
      const localBad = localSanity(fields);
      if (Object.keys(localBad).length) {
        const errs = {};
        Object.keys(localBad).forEach((name) => { errs[name.split(":")[0]] = localBad[name]; });
        setEntryErrs(errs);
        return;
      }
      // quota / offline — the basic checks already ran at addEntry
      setFinishNote(e.code === "quota" ? "The AI's daily requests are used up — opening your ledger with the basic checks." : "Couldn't reach the AI — opening your ledger with the basic checks.");
      setTimeout(done, 1600);
    } finally { setCheckingEntries(false); }
  };

  return (
    <div className="paper-bg" style={{
      fontFamily: "'IBM Plex Sans', sans-serif", minHeight: "100vh",
      display: "flex", alignItems: phone ? "flex-start" : "center", justifyContent: "center",
      padding: phone ? "34px 16px 44px" : "24px"
    }}>
      <style>{GLOBAL_CSS}</style>
      <div style={{ width: "100%", maxWidth: 470 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 18 }}>
          <Wallet size={19} color="#8A6B2E" />
          <span style={{ fontFamily: "'Caveat', cursive", color: "#3E3325", fontSize: 25, fontWeight: 600, lineHeight: 1 }}>Ledger</span>
          <div className="squiggle" style={{ width: 54, marginTop: 5, opacity: .85 }} />
        </div>

        <div style={{ display: "flex", gap: 6, marginBottom: 14, alignItems: "center" }}>
          {[1, 2].map((n) => (
            <span key={n} style={{ width: n === step ? 20 : 8, height: 8, borderRadius: 4, background: n === step ? "#B8863B" : "#D5CDB3", transition: "width .2s ease" }} />
          ))}
          <span style={{ fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#8A8375", marginLeft: 4 }}>
            {step === 1 ? "your budget" : "money already gone"}
          </span>
        </div>

        {step === 1 && (
          <Card className="fade-in">
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#8A6B2E", transform: "rotate(-0.8deg)", width: "fit-content" }}>
              {firstRun ? "first things first" : "let's re-do this"}
            </div>
            <h1 style={{ fontFamily: "'Fraunces', serif", fontWeight: 600, fontSize: phone ? 22 : 26, color: "#20302B", margin: "2px 0 0" }}>
              {firstRun ? "Set up your ledger" : "Redo your setup"}
            </h1>
            <div className="squiggle" style={{ width: 110, marginTop: 7 }} />

            <div className="scrap" style={{ background: "#F4F0E2", border: "1px solid #E4DCC4", borderRadius: "9px 6px 10px 7px", padding: "12px 16px", marginTop: 16 }}>
              <div style={{ fontFamily: "'Caveat', cursive", fontSize: 16.5, color: "#7A6B4A", fontWeight: 600 }}>today is</div>
              <div style={{ fontFamily: "'Fraunces', serif", fontSize: 19, color: "#20302B", fontWeight: 600, marginTop: 1 }}>{prettyDate}</div>
              <div style={{ fontSize: 13, color: "#8A8375", marginTop: 3 }}>
                day {dayN} of {dayTotal} this month — {daysLeft} days left to pace yourself
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <NumField
                label="What's your total budget for this month?"
                value={budget} onChange={setBudget} placeholder="0.00"
                onKeyDown={(e) => { if (e.key === "Enter" && budgetNum > 0) nextStep(); }}
              />
              <AiFieldError err={budgetErr} />
            </div>
            {budgetNum > 0 && !budgetErr && (
              <div className="fade-in" style={{ fontFamily: "'Caveat', cursive", fontSize: 17, color: "#3F6E52", marginTop: 10, transform: "rotate(-0.6deg)" }}>
                that's about {fmt(dailyAllowance)} a day for the {daysLeft} days left
              </div>
            )}

            <button onClick={nextStep} disabled={!(budgetNum > 0) || checking} style={{
              ...btnStyle("primary"), marginTop: 18, width: "100%", justifyContent: "center",
              opacity: budgetNum > 0 ? 1 : 0.45, cursor: budgetNum > 0 ? "pointer" : "not-allowed"
            }}>
              {checking
                ? <><Loader2 className="spin" size={15} /> the AI is checking that…</>
                : <>Next — what's already spent <ArrowRight size={15} /></>}
            </button>
            {aiNote && <div className="fade-in" style={{ fontSize: 12.5, color: "#8A5B15", marginTop: 8, textAlign: "center" }}>{aiNote}</div>}
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 15.5, color: "#8A8375", marginTop: 10, textAlign: "center" }}>
              you can change this anytime in settings
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card className="fade-in">
            <div style={{ fontFamily: "'Caveat', cursive", fontSize: 18.5, color: "#8A6B2E", transform: "rotate(-0.8deg)", width: "fit-content" }}>page two</div>
            <h1 style={{ fontFamily: "'Fraunces', serif", fontWeight: 600, fontSize: phone ? 22 : 26, color: "#20302B", margin: "2px 0 0" }}>What's already spent?</h1>
            <div className="squiggle" style={{ width: 110, marginTop: 7 }} />
            <div style={{ color: "#5C574B", fontSize: 14, marginTop: 8 }}>
              Since the 1st — coffee, rent, that thing on Friday. Jot down whatever's already been paid for, and before the ledger opens the AI gives each entry a quick reality check.
            </div>

            <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: phone ? "1fr" : "1fr 1fr", gap: 12 }}>
                <NumField label="Amount" value={amount} onChange={setAmount} placeholder="0.00"
                  onKeyDown={(e) => { if (e.key === "Enter") addEntry(); }} />
                <label style={{ display: "block", fontSize: 13.5, color: "#5C574B", fontWeight: 600 }}>When?
                  <input type="date" value={date} min={monthStartStr} max={todayStr}
                    onChange={(e) => setDate(e.target.value)} style={inputStyle()} />
                </label>
              </div>
              <div>
                <div style={{ fontSize: 13.5, color: "#5C574B", fontWeight: 600, marginBottom: 8 }}>Category</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {cats.map((c) => (
                    <button key={c} onClick={() => setCategory(c)} style={{
                      padding: "6px 12px", fontSize: 13, cursor: "pointer",
                      borderRadius: category === c ? "9px 12px 10px 12px" : "12px 8px 11px 9px",
                      border: category === c ? "1.5px solid transparent" : "1.5px dashed #C4BCA2",
                      background: category === c ? catColor(c) : "transparent",
                      color: category === c ? "#fff" : "#5C574B", fontWeight: 600,
                      transform: category === c ? "rotate(-1.2deg)" : "none",
                      boxShadow: category === c ? "0 2px 4px rgba(70,55,20,.18)" : "none",
                      transition: "transform .12s ease, background .12s ease"
                    }}>{c}</button>
                  ))}
                </div>
              </div>
              <label style={{ display: "block", fontSize: 13.5, color: "#5C574B", fontWeight: 600 }}>
                Note (optional)
                <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. groceries at the market" style={inputStyle()} />
              </label>
              <button onClick={addEntry} style={{ ...btnStyle("outline"), justifyContent: "center" }}>
                <PlusCircle size={15} /> Jot it down
              </button>
            </div>

            {entries.length > 0 && (
              <div className="fade-in" style={{ marginTop: 14 }}>
                {entries.map((e) => (
                  <React.Fragment key={e.id}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", rowGap: 2, gap: 10, padding: "8px 0", borderBottom: "1px dotted #CFC7AC", fontSize: 14 }}>
                      <div>
                        <span style={{ color: "#20302B" }}>{e.category}</span>
                        {e.note && <span style={{ color: "#8A8375" }}> — {e.note}</span>}
                      </div>
                      <div style={{ display: "flex", gap: 10, color: "#5C574B", alignItems: "center" }}>
                        <span>{e.date}</span>
                        <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#20302B" }}>{fmt2(Number(e.amount))}</span>
                        <button onClick={() => setEntries((prev) => prev.filter((x) => x.id !== e.id))} style={iconBtnStyle} aria-label="remove entry"><Trash2 size={13} /></button>
                      </div>
                    </div>
                    {entryErrs[e.id] && <AiFieldError err={entryErrs[e.id]} />}
                  </React.Fragment>
                ))}
                <div className="scrap" style={{ background: "#F4F0E2", border: "1px solid #E4DCC4", borderRadius: "9px 6px 10px 7px", padding: "10px 14px", marginTop: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                    <span style={{ fontFamily: "'Caveat', cursive", fontSize: 16.5, color: "#7A6B4A", fontWeight: 600 }}>so far this month</span>
                    <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 17, color: "#20302B" }}>{fmt2(total)}</span>
                  </div>
                  {budgetNum > 0 && (
                    <>
                      <div style={{ height: 9, background: "#EDE7D4", borderRadius: "4px 5px 4px 5px", marginTop: 8, overflow: "hidden", boxShadow: "inset 0 1px 2px rgba(70,55,20,.12)" }}>
                        <div style={{ height: "100%", width: `${Math.min(100, (total / budgetNum) * 100)}%`, background: total > budgetNum ? "#A23E34" : "#3F6E52", borderRadius: "4px 5px 4px 5px" }} />
                      </div>
                      <div style={{ fontSize: 12.5, color: "#8A8375", marginTop: 5 }}>
                        {fmt2(total)} of your {fmt(budgetNum)} budget
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {Object.keys(entryErrs).length > 0 && (
              <div className="fade-in" style={{ marginTop: 12, fontSize: 13, color: "#8C3323" }}>
                The AI flagged {Object.keys(entryErrs).length} {Object.keys(entryErrs).length === 1 ? "entry" : "entries"} below — fix or remove {Object.keys(entryErrs).length === 1 ? "it" : "them"} before opening the ledger.
              </div>
            )}
            <button onClick={finish} disabled={checkingEntries} style={{ ...btnStyle("primary"), marginTop: 18, width: "100%", justifyContent: "center", opacity: checkingEntries ? 0.6 : 1 }}>
              {checkingEntries
                ? <><Loader2 className="spin" size={15} /> the AI is checking the entries…</>
                : <>{entries.length > 0 ? "Open my ledger" : "Start with a clean page"} <ArrowRight size={15} /></>}
            </button>
            {finishNote && <div className="fade-in" style={{ fontSize: 12.5, color: "#8A5B15", marginTop: 8, textAlign: "center" }}>{finishNote}</div>}
            <button onClick={() => setStep(1)} style={{ ...btnStyle("ghost"), margin: "8px auto 0", display: "flex" }}>
              ← back to budget
            </button>
          </Card>
        )}
      </div>
    </div>
  );
}

/* ----------------------------- styles ----------------------------- */

function inputStyle() {
  return { display: "block", width: "100%", marginTop: 6, border: "none", borderBottom: "2px solid #D5CDB3", borderRadius: 0, padding: "8px 2px", fontSize: 14.5, background: "transparent", outline: "none", boxSizing: "border-box", transition: "border-color .15s ease" };
}
function labelStyle() { return { fontSize: 13.5, color: "#5C574B", fontWeight: 600 }; }
function btnStyle(kind) {
  const base = { display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, cursor: "pointer", padding: "10px 16px", border: "1px solid transparent", transition: "transform .12s ease, background .12s ease, box-shadow .12s ease" };
  if (kind === "primary") return { ...base, background: "#2A3B33", color: "#fff", borderRadius: "10px 7px 11px 8px", boxShadow: "0 2px 4px rgba(35,50,42,.2)" };
  if (kind === "outline") return { ...base, background: "transparent", color: "#20302B", border: "1.5px dashed #B4AB8F", borderRadius: "11px 8px 12px 9px", marginTop: 6 };
  return { ...base, background: "transparent", color: "#5C574B", padding: "6px 4px", borderRadius: 6 };
}
const iconBtnStyle = { background: "transparent", border: "1px dashed #C9C1A6", borderRadius: "7px 5px 8px 5px", padding: 6, cursor: "pointer", color: "#8A8375", transition: "color .12s ease" };

/* ----------------------------- app ----------------------------- */

const TABS = [
  { id: "dashboard", label: "Home", short: "Home", icon: Home },
  { id: "add", label: "Money in & out", short: "Add", icon: PlusCircle },
  { id: "analysis", label: "Analysis", short: "Charts", icon: BarChart3 },
  { id: "goals", label: "Goals", short: "Goals", icon: Target },
  { id: "buy", label: "Should I buy this?", short: "Buy?", icon: HelpCircle },
  { id: "insights", label: "Insights", short: "Notes", icon: TrendingUp },
  { id: "settings", label: "Settings", short: "Setup", icon: SettingsIcon },
];

function App() {
  const [tab, setTab] = useState("dashboard");
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState([]);
  const [goals, setGoals] = useState([]);
  const [income, setIncome] = useState([]);
  const [customCats, setCustomCats] = useState([]);
  const [settings, setSettings] = useState({ monthlyBudget: "", monthlyIncome: "", hourlyWage: "", categoryBudgets: {} });
  const [needsSetup, setNeedsSetup] = useState(false);
  const [returningUser, setReturningUser] = useState(false);
  const [addMode, setAddMode] = useState("expense");
  const phone = useMedia("(max-width: 700px)");
  const goTab = useCallback((id) => { setTab(id); window.scrollTo(0, 0); }, []);
  const goAdd = useCallback((mode) => { setAddMode(mode || "expense"); setTab("add"); window.scrollTo(0, 0); }, []);
  const cats = useMemo(() => [...CATEGORIES, ...customCats], [customCats]);

  useEffect(() => {
    (async () => {
      const [e, g, s, inc, cc] = await Promise.all([
        loadKey("finance:expenses", null),
        loadKey("finance:goals", []),
        loadKey("finance:settings", { monthlyBudget: 2000, monthlyIncome: "", hourlyWage: "", categoryBudgets: {} }),
        loadKey("finance:income", []),
        loadKey("finance:customCats", []),
      ]);
      const hasData = e !== null;
      setExpenses(hasData ? e : []);
      setGoals(g);
      setSettings(s);
      setIncome(Array.isArray(inc) ? inc : []);
      setCustomCats(Array.isArray(cc) ? cc : []);
      const done = await loadKey("finance:onboarded", false);
      setReturningUser(hasData || done);
      setNeedsSetup(!hasData && !done);
      setLoading(false);
    })();
  }, []);

  const addExpense = useCallback((exp) => {
    setExpenses((prev) => { const next = [...prev, exp]; saveKey("finance:expenses", next); return next; });
  }, []);
  const addGoal = useCallback((goal) => {
    setGoals((prev) => { const next = [...prev, goal]; saveKey("finance:goals", next); return next; });
  }, []);
  const updateGoal = useCallback((id, patch) => {
    setGoals((prev) => { const next = prev.map((g) => (g.id === id ? { ...g, ...patch } : g)); saveKey("finance:goals", next); return next; });
  }, []);
  const removeGoal = useCallback((id) => {
    setGoals((prev) => { const next = prev.filter((g) => g.id !== id); saveKey("finance:goals", next); return next; });
  }, []);
  const updateSettings = useCallback((s) => { setSettings(s); saveKey("finance:settings", s); }, []);
  const addIncome = useCallback((entry) => {
    setIncome((prev) => { const next = [...prev, entry]; saveKey("finance:income", next); return next; });
  }, []);
  const removeIncome = useCallback((id) => {
    setIncome((prev) => { const next = prev.filter((e) => e.id !== id); saveKey("finance:income", next); return next; });
  }, []);
  const addCategory = useCallback((name) => {
    setCustomCats((prev) => { const next = prev.includes(name) ? prev : [...prev, name]; saveKey("finance:customCats", next); return next; });
  }, []);
  const removeCategory = useCallback((name) => {
    setCustomCats((prev) => { const next = prev.filter((c) => c !== name); saveKey("finance:customCats", next); return next; });
  }, []);
  const resetAll = useCallback(() => {
    const ok = typeof window !== "undefined" && window.confirm ? window.confirm("Clear all expenses, money-in entries, goals, and settings? This can't be undone.") : true;
    if (!ok) return;
    setExpenses([]); setGoals([]); setIncome([]);
    const blank = { monthlyBudget: "", monthlyIncome: "", hourlyWage: "", categoryBudgets: {} };
    setSettings(blank);
    saveKey("finance:expenses", []); saveKey("finance:goals", []); saveKey("finance:income", []); saveKey("finance:settings", blank);
    saveKey("finance:onboarded", false);
    setReturningUser(false); // forget we've met — the wizard shows the original first-run page, empty fields included
    setNeedsSetup(true);
    setTab("dashboard"); // once all the info is entered, you land back on Home, like a fresh start
    window.scrollTo(0, 0);
  }, []);
  const finishOnboarding = useCallback(({ budget, expenses: entries }) => {
    setSettings((prev) => {
      const next = { ...prev, monthlyBudget: budget > 0 ? budget : "" };
      saveKey("finance:settings", next);
      return next;
    });
    const stamped = entries.map((en) => ({ ...en }));
    setExpenses(stamped);
    saveKey("finance:expenses", stamped);
    saveKey("finance:onboarded", true);
    setNeedsSetup(false);
    window.scrollTo(0, 0);
  }, []);
  const redoSetup = useCallback(() => setNeedsSetup(true), []);

  if (loading) {
    return (
      <div className="paper-bg" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", color: "#7A6B4A" }}>
        <style>{GLOBAL_CSS}</style>
        <Loader2 className="spin" size={20} style={{ marginRight: 10 }} />
        <span style={{ fontFamily: "'Caveat', cursive", fontSize: 21 }}>opening your ledger…</span>
      </div>
    );
  }

  if (needsSetup) {
    return (
      <Onboarding
        firstRun={!returningUser}
        initialBudget={returningUser ? settings.monthlyBudget : ""}
        initialExpenses={returningUser ? expenses : []}
        onDone={finishOnboarding}
        cats={cats}
      />
    );
  }

  return (
    <div className="paper-bg" style={{ fontFamily: "'IBM Plex Sans', sans-serif", minHeight: "100vh" }}>
      <style>{GLOBAL_CSS}</style>
      {phone && (
        <div className="sidebar-ink" style={{ position: "sticky", top: 0, zIndex: 40, display: "flex", alignItems: "center", gap: 9, padding: "13px 16px 11px", borderBottom: "1px solid rgba(233,226,206,.16)" }}>
          <Wallet size={19} color="#D9C48A" />
          <span style={{ fontFamily: "'Caveat', cursive", color: "#F1EEE4", fontSize: 24, fontWeight: 600, lineHeight: 1 }}>Ledger</span>
          <div className="squiggle" style={{ width: 58, marginTop: 5, opacity: .85 }} />
        </div>
      )}
      <div style={{ display: "flex", minHeight: "100vh", alignItems: "flex-start" }}>
        {!phone && (
          <div className="sidebar-ink" style={{ width: 212, padding: "24px 14px", flexShrink: 0, position: "sticky", top: 0, height: "100vh", overflowY: "auto" }}>
            <div style={{ padding: "0 8px 18px", borderBottom: "1px dashed rgba(233,226,206,.25)", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                <Wallet size={20} color="#D9C48A" />
                <span style={{ fontFamily: "'Caveat', cursive", color: "#F1EEE4", fontSize: 26, fontWeight: 600, lineHeight: 1 }}>Ledger</span>
              </div>
              <div className="squiggle" style={{ width: 74, marginTop: 8, marginLeft: 31, opacity: .85 }} />
            </div>
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button key={t.id} onClick={() => goTab(t.id)} className="nav-btn" style={{
                  display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left",
                  padding: "10px 12px", border: "none", cursor: "pointer", marginBottom: 3,
                  borderRadius: active ? "12px 3px 14px 4px" : 8,
                  background: active ? "#3B4E45" : "transparent", color: active ? "#F1EEE4" : "#B7C2BC",
                  fontSize: 13.8, fontWeight: active ? 600 : 500,
                  transform: active ? "rotate(-0.5deg)" : "none",
                  transition: "background .2s ease, color .2s ease, transform .15s ease"
                }}>
                  <Icon size={16} />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0, padding: phone ? "18px 14px calc(94px + env(safe-area-inset-bottom))" : "30px 36px 56px", overflowX: "hidden" }}>
          <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <div key={tab} className="page-enter">
          {tab === "dashboard" && <Dashboard expenses={expenses} goals={goals} settings={settings} income={income} removeIncome={removeIncome} goAdd={goAdd} setTab={goTab} />}
          {tab === "add" && <AddExpense addExpense={addExpense} addIncome={addIncome} cats={cats} mode={addMode} setMode={setAddMode} />}
          {tab === "analysis" && <Analysis expenses={expenses} goals={goals} settings={settings} income={income} />}
          {tab === "goals" && <Goals goals={goals} addGoal={addGoal} updateGoal={updateGoal} removeGoal={removeGoal} />}
          {tab === "buy" && <BuyAnalysis expenses={expenses} goals={goals} settings={settings} income={income} cats={cats} />}
          {tab === "insights" && <InsightsView expenses={expenses} goals={goals} settings={settings} income={income} />}
          {tab === "settings" && <SettingsView settings={settings} updateSettings={updateSettings} resetAll={resetAll} onRedoSetup={redoSetup} cats={cats} addCategory={addCategory} removeCategory={removeCategory} />}
          </div>
          </div>
        </div>
      </div>
      {phone && (
        <nav className="sidebar-ink" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, display: "flex", alignItems: "stretch", padding: "6px 6px calc(6px + env(safe-area-inset-bottom))", borderTop: "1px solid rgba(233,226,206,.16)", boxShadow: "0 -6px 18px rgba(18,26,22,.22)" }}>
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button key={t.id} onClick={() => goTab(t.id)} style={{
                flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
                background: active ? "rgba(233,226,206,.09)" : "transparent", border: "none", cursor: "pointer",
                padding: "6px 0 4px", borderRadius: 9, color: active ? "#F1EEE4" : "#93A29B",
                fontSize: 10.5, fontWeight: 600, letterSpacing: .2,
                transition: "background .2s ease, color .2s ease"
              }}>
                <Icon size={19} strokeWidth={active ? 2.3 : 1.9} />
                <span style={{ transform: active ? "rotate(-1.4deg)" : "none", whiteSpace: "nowrap" }}>{t.short}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export default App;
