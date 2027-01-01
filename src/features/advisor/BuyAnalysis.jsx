import { useState } from "react";
import { AlertTriangle, HelpCircle, Info, Lightbulb, Loader2, TrendingUp } from "lucide-react";
import { aiWorthIt, AI_LIMIT } from "../../ai.js";
import { Card, NumField, SectionTitle, ToneBadge, btnStyle, inputStyle, labelStyle } from "../../components/ui.jsx";
import { catColor, fmt, fmt2, getMonthExpenses, sum } from "../finance/calculations.js";
import { analyzePurchase, WANT_LEVELS } from "./purchaseAnalysis.js";
import { localSanity } from "../expenses/localSanity.js";
import { useMedia } from "../../hooks/useMedia.js";
import { useCurrency } from "../finance/CurrencyContext.jsx";

const TONE_BAR = { low: "#4E7A58", moderate: "#C08A2E", high: "#B45A44", over: "#8C3323", unset: "#9A937F" };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function chipStyle(selected, selectedBg) {
  return {
    padding: "6px 12px", fontSize: 13, cursor: "pointer",
    borderRadius: selected ? 6 : 6,
    border: selected ? "1.5px solid transparent" : "1px solid #C3C9D0",
    background: selected ? selectedBg : "transparent",
    color: selected ? "#fff" : "#4B535C", fontWeight: 600,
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
  const { currency, rate, toBase, fromBase, fmt, fmt2 } = useCurrency();

  const clearStale = () => { setResult(null); setInvalid(null); };

  const analyze = async () => {
    if (busy) return;
    const displayAmount = Number(amount);
    if (!amount || !(displayAmount > 0) || !Number.isFinite(displayAmount)) return;
    setBusy(true); clearStale();
    const amt = toBase(displayAmount);
    const local = analyzePurchase({ amount: amt, category, item, want }, expenses, goals, settings, new Date(), currency, rate);
    const moneyIn = sum(getMonthExpenses(income || []), "amount");
    try {
      const ai = await aiWorthIt({
        item: (item || "").trim() || category,
        category,
        amount: displayAmount,
        currency,
        want,
        labels: ["budget fit", "this month's pace", `room in ${category}`, "goal impact", "hours of work", "how much you want it"],
        computed: {
          remainingBudget: r2(fromBase(local.remainingBudget)),
          daysLeft: local.daysLeft,
          pctOfRemaining: local.pctOfRemaining === null ? null : Math.round(local.pctOfRemaining * 10) / 10,
          hoursOfWork: local.hoursOfWork === null ? null : Math.round(local.hoursOfWork * 10) / 10,
          catSpent: r2(fromBase(local.catSpent)),
          catBudget: r2(fromBase(local.catBudget)),
          dailyAllowance: local.noBudget ? null : r2(fromBase(Math.max(0, local.remainingBudget) / local.daysLeft)),
          monthlyPacePct: Math.round(local.risk.pct),
          goalImpacts: local.goalImpacts.map((g) => ({ name: g.name, delayDays: g.delayDays == null ? null : Math.round(g.delayDays) })),
          noBudget: local.noBudget,
          moneyIn: r2(fromBase(moneyIn))
        }
      });
      if (ai.invalid) setInvalid(ai);
      else setResult({ ...local, score: ai.score, verdict: ai.verdict, tone: ai.tone, headline: ai.headline, advice: ai.advice, factors: ai.factors, engine: "ai", cached: ai.cached });
    } catch (e) {
      const localBad = localSanity([{ name: "amount", label: "Cost", value: String(displayAmount), kind: "money" }], currency);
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
              <div style={{ fontSize: 13.5, color: "#4B535C", fontWeight: 600, marginBottom: 8 }}>Category</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {cats.map((c) => (
                  <button key={c} onClick={() => { clearStale(); setCategory(c); }} style={chipStyle(category === c, catColor(c))}>{c}</button>
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 13.5, color: "#4B535C", fontWeight: 600, marginBottom: 8 }}>How much do you want it?</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {WANT_LEVELS.map((w) => (
                  <button key={w.v} onClick={() => { clearStale(); setWant(w.v); }} style={chipStyle(want === w.v, "#1F5C46")}>{w.label}</button>
                ))}
              </div>
              <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#6B737C", marginTop: 8, width: "fit-content" }}>
                Be honest — this changes the answer
              </div>
            </div>
            <button onClick={analyze} disabled={busy || !(Number(amount) > 0)} style={{
              ...btnStyle("primary"), width: "100%", justifyContent: "center", marginTop: 2,
              opacity: busy || !(Number(amount) > 0) ? 0.55 : 1
            }}>
              {busy ? <><Loader2 className="spin" size={15} /> weighing it…</> : <><TrendingUp size={15} /> Weigh it for me</>}
            </button>
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#6B737C", marginTop: 8, textAlign: "center" }}>
              One AI request per check — identical inputs come back free from the cache
            </div>
          </div>
        </Card>

        <div>
          {!result && !busy && !invalid && (
            <Card className="rise d2" style={{ color: "#6B737C", textAlign: "center", padding: narrow ? "30px 16px" : 40 }}>
              <Info size={22} style={{ marginBottom: 8 }} />
              <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14 }}>Type the thing, the price, and how much you want it — then let the AI do the thinking.</div>
            </Card>
          )}
          {busy && (
            <Card className="fade-in" style={{ color: "#4B535C", textAlign: "center", padding: narrow ? "30px 16px" : 40 }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <Loader2 className="spin" size={22} />
                <div className="blink" style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14 }}>The AI is weighing it… usually a few seconds</div>
              </div>
            </Card>
          )}
          {invalid && (
            <Card className="fade-in">
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <AlertTriangle size={18} color="#8C3323" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 17, color: "#8C3323", fontWeight: 600 }}>The AI flagged those inputs</div>
                  <div style={{ fontSize: 14, color: "#1F2328", marginTop: 6 }}>{invalid.reason}</div>
                  {invalid.suggestion && <div style={{ fontSize: 13.5, color: "#4B535C", marginTop: 4 }}>Try: {invalid.suggestion}</div>}
                </div>
              </div>
            </Card>
          )}
          {result && (
            <Card className="fade-in">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
                <div>
                  <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 22, color: "#1F2328", overflowWrap: "anywhere" }}>{item || "This purchase"}</div>
                  <div style={{ fontVariantNumeric: "tabular-nums", fontSize: 15, color: "#4B535C" }}>{fmt2(result.amt)}</div>
                </div>
                <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <ToneBadge tone={result.tone}>{result.verdict}</ToneBadge>
                  <span style={{
                    fontSize: 11, fontWeight: 700, letterSpacing: 0.4, padding: "3px 8px",
                    color: result.engine === "ai" ? "#2E5A3F" : "#8A5B15",
                    background: result.engine === "ai" ? "#EAF1E9" : "#FBF0DD",
                    border: `1px solid ${result.engine === "ai" ? "#BFD8C3" : "#EAD2A0"}`,
                    borderRadius: 6
                  }}>{result.engine === "ai" ? "AI advice" : "offline estimate"}</span>
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                  <span style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600 }}>Worth-it score</span>
                  <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 14, color: "#4B535C" }}>{result.score} / 100</span>
                </div>
                <div style={{ height: 10, background: "#E9ECEF", borderRadius: 6, overflow: "hidden" }}>
                  <div style={{
                    width: `${Math.max(3, result.score)}%`, height: "100%",
                    background: TONE_BAR[result.tone] || TONE_BAR.unset,
                    borderRadius: 6, transition: "width .45s ease, background .3s ease"
                  }} />
                </div>
              </div>

              <div className="sticky" style={{ padding: "13px 16px 11px", marginBottom: 16 }}>
                <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#1F2328", fontWeight: 700, width: "fit-content", marginBottom: 2 }}>The bottom line</div>
                <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 16, color: "#1F2328", lineHeight: 1.45 }}>{result.headline}</div>
              </div>

              {result.engine === "local" && result.engineNote && (
                <div style={{ fontSize: 12.5, color: "#6B737C", marginBottom: 12 }}>{result.engineNote}</div>
              )}
              {result.engine === "ai" && result.cached && (
                <div style={{ fontSize: 12.5, color: "#6B737C", marginBottom: 12 }}>Same inputs as an earlier check — pulled from today's cache, no request spent.</div>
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

              <div style={{ borderTop: "1px solid #E3E6E9", paddingTop: 14, marginBottom: 14 }}>
                <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 6 }}>The advice</div>
                {result.advice.map((a, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, fontSize: 14, color: "#1F2328", marginBottom: 7, lineHeight: 1.5 }}>
                    <Lightbulb size={15} color="#1F5C46" style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>{a}</span>
                  </div>
                ))}
              </div>

              <div style={{ borderTop: "1px solid #E3E6E9", paddingTop: 14 }}>
                <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8 }}>How I weighed it</div>
                {result.factors.map((f) => (
                  <div key={f.label} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                    <span style={{ width: narrow ? 128 : 150, fontSize: 13, color: "#4B535C", flexShrink: 0, overflowWrap: "anywhere" }} title={f.note || undefined}>{f.label}</span>
                    <div style={{ flex: 1, height: 7, background: "#E9ECEF", borderRadius: 5, overflow: "hidden" }}>
                      <div style={{
                        width: `${Math.max(4, Math.round(f.v * 100))}%`, height: "100%",
                        background: f.v >= 0.75 ? "#4E7A58" : f.v >= 0.45 ? "#C08A2E" : "#B45A44",
                        borderRadius: 5, transition: "width .3s ease"
                      }} />
                    </div>
                    <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 12.5, color: "#6B737C", width: 26, textAlign: "right", flexShrink: 0 }}>{Math.round(f.v * 100)}</span>
                  </div>
                ))}
              </div>

              {result.goalImpacts.length > 0 && (
                <div style={{ marginTop: 14, borderTop: "1px solid #E3E6E9", paddingTop: 12 }}>
                  <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 6 }}>Impact on each goal</div>
                  {result.goalImpacts.map((g) => (
                    <div key={g.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "5px 0", color: "#4B535C" }}>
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
    <div className="scrap" style={{ background: "#F6F7F8", border: "1px solid #DDE1E5", borderRadius: 6, padding: "10px 14px" }}>
      <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#4B535C", fontWeight: 600, lineHeight: 1 }}>{label}</div>
      <div style={{ fontVariantNumeric: "tabular-nums", fontSize: 19, color: "#1F2328", marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "#6B737C", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
export { BuyAnalysis, MetricBox };
