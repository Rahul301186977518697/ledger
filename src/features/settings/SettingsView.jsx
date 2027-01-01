import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, PlusCircle, Trash2 } from "lucide-react";
import { aiGetConfig, aiSetConfig, aiUsage, aiValidate, AI_LIMIT } from "../../ai.js";
import { AiFieldError, BaseNumField, Card, SectionTitle, btnStyle, iconBtnStyle, inputStyle, labelStyle } from "../../components/ui.jsx";
import { CATEGORIES, catColor } from "../finance/calculations.js";
import { localSanity } from "../expenses/localSanity.js";
import { useCurrency } from "../finance/CurrencyContext.jsx";

const AI_MODEL_SUGGESTIONS = [
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free"
];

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
      <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 16, color: "#1F2328", fontWeight: 700, width: "fit-content" }}>The AI brain</div>
      <div style={{ fontSize: 13.5, color: "#4B535C", marginTop: 4 }}>
        Every value you enter is sent to an AI for a reality check, and the analysis, captions and insights are its work too. It's allowed {AI_LIMIT} requests a day — this ledger counts every one and stops asking when it hits the cap.
      </div>

      <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#4B535C", marginBottom: 6 }}>
          <span>Requests today</span>
          <span style={{ fontVariantNumeric: "tabular-nums" }}>{used} / {AI_LIMIT}</span>
        </div>
        <div style={{ height: 9, background: "#E9ECEF", borderRadius: 6, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${pct}%`, background: pct >= 100 ? "#A23E34" : pct >= 70 ? "#C08A2E" : "#3F6E52", borderRadius: 6, transition: "width .4s" }} />
        </div>
        <div style={{ fontSize: 12, color: "#6B737C", marginTop: 5 }}>resets at midnight UTC · identical repeat checks come free from the cache</div>
      </div>

      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        <label style={labelStyle()}>Model
          <input list="ai-models" style={{ ...inputStyle(), fontVariantNumeric: "tabular-nums", fontSize: 13 }} value={cfg.model}
            onChange={(e) => setCfg({ ...cfg, model: e.target.value })} />
          <datalist id="ai-models">
            {AI_MODEL_SUGGESTIONS.map((m) => <option key={m} value={m} />)}
          </datalist>
        </label>
        <label style={labelStyle()}>API key (OpenRouter)
          <input type="password" style={{ ...inputStyle(), fontVariantNumeric: "tabular-nums", fontSize: 13 }} value={cfg.key}
            onChange={(e) => setCfg({ ...cfg, key: e.target.value })} />
        </label>
        <button
          onClick={() => { aiSetConfig({ model: cfg.model.trim(), key: cfg.key.trim() }); setSaved(true); setTimeout(() => setSaved(false), 2000); }}
          style={{ ...btnStyle("outline"), width: "fit-content" }}>
          {saved ? <><CheckCircle2 size={15} /> Saved</> : "Save AI settings"}
        </button>
        <div style={{ fontSize: 12, color: "#6B737C" }}>
          No key is bundled with the app. Your key is stored in this browser only, but browser-side keys are visible to anyone using that browser. Ledger data sent for AI features goes to OpenRouter.
        </div>
      </div>
    </Card>
  );
}

function SettingsView({ settings, updateSettings, resetAll, onRedoSetup, cats, addCategory, removeCategory }) {
  const { currency, rate, rateDate, rateStatus, rateError, selectCurrency, refreshRate, fromBase } = useCurrency();
  const [local, setLocal] = useState(settings);
  const [checking, setChecking] = useState(false);
  const [errs, setErrs] = useState({});
  const [savedNote, setSavedNote] = useState(null);
  const [newCat, setNewCat] = useState("");
  const [catChecking, setCatChecking] = useState(false);
  const [catErr, setCatErr] = useState(null);
  const [currencyChecking, setCurrencyChecking] = useState(false);
  useEffect(() => setLocal(settings), [settings]);

  const changeCurrency = async (event) => {
    const next = event.target.value;
    if (currencyChecking) return;
    setCurrencyChecking(true);
    await selectCurrency(next);
    setCurrencyChecking(false);
  };

  const save = async () => {
    if (checking) return;
    setChecking(true); setErrs({});
    const fields = [];
    if (String(local.monthlyBudget ?? "").trim() !== "") fields.push({ name: "monthlyBudget", label: "Monthly budget", value: String(fromBase(local.monthlyBudget)), kind: "monthly-money" });
    if (String(local.monthlyIncome ?? "").trim() !== "") fields.push({ name: "monthlyIncome", label: "Monthly income", value: String(fromBase(local.monthlyIncome)), kind: "monthly-money" });
    if (String(local.hourlyWage ?? "").trim() !== "") fields.push({ name: "hourlyWage", label: "Hourly wage", value: String(fromBase(local.hourlyWage)), kind: "money" });
    Object.entries(local.categoryBudgets || {}).forEach(([c, v]) => {
      if (String(v ?? "").trim() !== "") fields.push({ name: "cat-" + c, label: `${c} category limit`, value: String(fromBase(v)), kind: "monthly-money" });
    });
    const commit = () => {
      updateSettings(local);
      setSavedNote("Saved — every number got the AI once-over.");
      setTimeout(() => setSavedNote(null), 2600);
    };
    try {
      if (fields.length) {
        const { results } = await aiValidate(fields, { currency });
        const bad = Object.fromEntries(Object.entries(results).filter(([, r]) => r.verdict === "reject"));
        if (Object.keys(bad).length) { setErrs(bad); return; }
      }
      commit();
    } catch (e) {
      const localBad = localSanity(fields, currency);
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
      // Keep local category checks available offline.
      addCategory(name);
      setNewCat("");
    } finally { setCatChecking(false); }
  };

  return (
    <div>
      <SectionTitle title="Settings" sub="These numbers drive the pace check and the 'should I buy this?' math — the AI double-checks each one when you save." />
      <Card style={{ maxWidth: 520, marginBottom: 16 }}>
        <label style={labelStyle()}>Display currency
          <select value={currency} onChange={changeCurrency} disabled={currencyChecking} style={inputStyle()}>
            <option value="USD">USD — US Dollar</option>
            <option value="INR">INR — Indian Rupee</option>
          </select>
        </label>
        <div style={{ fontSize: 12.5, color: "#6B737C", marginTop: 8 }}>
          {rateDate
            ? `1 USD = ${rate.toFixed(2)} INR · rate date ${rateDate}${rateStatus === "stale" ? " · using the last saved rate" : ""}`
            : rateStatus === "loading" ? "Loading the USD/INR exchange rate…"
              : "INR selection needs an exchange rate. Your saved amounts stay in USD."}
        </div>
        {rateError && (
          <div role="alert" style={{ fontSize: 12.5, color: "#8C3323", marginTop: 6 }}>
            {rateError} {rateStatus === "stale" && "Using the last saved rate."}
          </div>
        )}
        <button onClick={refreshRate} disabled={rateStatus === "loading"} style={{ ...btnStyle("ghost"), marginTop: 4 }}>
          {rateStatus === "loading" ? "Updating rate…" : "Refresh exchange rate"}
        </button>
      </Card>
      <Card className="rise d1" style={{ maxWidth: 520 }}>
        <div style={{ display: "grid", gap: 16 }}>
          <div>
            <BaseNumField label="Monthly budget" value={local.monthlyBudget} onChange={(v) => setLocal({ ...local, monthlyBudget: v })} />
            <AiFieldError err={errs.monthlyBudget} />
          </div>
          <div>
            <BaseNumField label="Monthly income (optional)" value={local.monthlyIncome} onChange={(v) => setLocal({ ...local, monthlyIncome: v })} />
            <AiFieldError err={errs.monthlyIncome} />
          </div>
          <div>
            <BaseNumField label="Hourly wage (optional, refines 'hours of work')" value={local.hourlyWage} onChange={(v) => setLocal({ ...local, hourlyWage: v })} />
            <AiFieldError err={errs.hourlyWage} />
          </div>
          <div>
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 2 }}>Your categories</div>
            <div style={{ fontSize: 12.5, color: "#6B737C", marginBottom: 8 }}>
              Add your own — they show up everywhere you pick a category. Built-ins stay; removing a custom one keeps its old entries in your totals.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
              {cats.map((c) => (
                <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: 6, fontSize: 13, borderRadius: 6, border: "1px solid #C3C9D0", color: "#1F2328", background: "#F6F7F8" }}>
                  <span style={{ width: 9, height: 9, borderRadius: 3, background: catColor(c), display: "inline-block", flexShrink: 0 }} />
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
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8 }}>Category limits — optional</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {cats.map((c) => (
                <div key={c}>
                  <BaseNumField label={c} value={local.categoryBudgets?.[c] ?? ""} placeholder="0.00"
                    onChange={(value) => setLocal({ ...local, categoryBudgets: { ...local.categoryBudgets, [c]: value } })} />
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
          <button onClick={onRedoSetup} style={{ ...btnStyle("ghost"), color: "#4B535C" }}>Redo welcome setup</button>
        </div>
      </Card>
      <AiPanel />
    </div>
  );
}

export { SettingsView };
