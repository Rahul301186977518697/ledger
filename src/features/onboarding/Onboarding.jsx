import { useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, PlusCircle, Trash2, Wallet } from "lucide-react";
import { aiValidate } from "../../ai.js";
import { AiFieldError, Card, GLOBAL_CSS, NumField, StorageWarning, btnStyle, iconBtnStyle, inputStyle } from "../../components/ui.jsx";
import { catColor, daysInMonth, localDateString, monthLabel, sum, uid } from "../finance/calculations.js";
import { localSanity } from "../expenses/localSanity.js";
import { useMedia } from "../../hooks/useMedia.js";
import { useCurrency } from "../finance/CurrencyContext.jsx";

function Onboarding({ firstRun, initialBudget, initialExpenses, onDone, cats, storageWarning, dismissStorageWarning }) {
  const currencyContext = useCurrency();
  const now = new Date();
  const pad2 = (x) => String(x).padStart(2, "0");
  const todayStr = localDateString(now);
  const monthStartStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`;
  const prettyDate = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const dayN = now.getDate();
  const dayTotal = daysInMonth(now);
  const daysLeft = dayTotal - dayN + 1;

  const phone = useMedia("(max-width: 700px)");
  const [step, setStep] = useState(1);
  const [budget, setBudget] = useState(initialBudget ? String(currencyContext.fromBase(initialBudget)) : "");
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

  const budgetNum = currencyContext.toBase(Number(budget) || 0);
  const dailyAllowance = budgetNum > 0 ? budgetNum / daysLeft : 0;
  const total = sum(entries, "amount");

  const addEntry = () => {
    const amt = Number(amount);
    if (!amt || amt <= 0 || !Number.isFinite(amt)) return;
    setEntries((prev) => [...prev, { id: uid(), amount: currencyContext.toBase(amt), category, date: date || todayStr, note: note.trim() }]);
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
        { month: monthLabel(now), daysLeft, currency: currencyContext.currency }
      );
      if (results.budget?.verdict === "reject") setBudgetErr(results.budget);
      else setStep(2);
    } catch (e) {
      const localBad = localSanity([{ name: "budget", label: "Total monthly budget", value: budget, kind: "monthly-money" }], currencyContext.currency);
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
      fields.push({ name: e.id, label: `Amount for "${e.note || e.category}"`, value: String(currencyContext.fromBase(e.amount)), kind: "money" });
      if (e.note) fields.push({ name: e.id + ":note", label: "Note text", value: e.note, kind: "text" });
    });
    const done = () => onDone({ budget: budgetNum, expenses: entries });
    try {
      if (fields.length) {
        const { results } = await aiValidate(fields, { month: monthLabel(now), currency: currencyContext.currency });
        const errs = {};
        let bad = false;
        Object.entries(results).forEach(([name, r]) => {
          if (r.verdict === "reject") { bad = true; errs[name.split(":")[0]] = r; }
        });
        if (bad) { setEntryErrs(errs); return; }
      }
      done();
    } catch (e) {
      const localBad = localSanity(fields, currencyContext.currency);
      if (Object.keys(localBad).length) {
        const errs = {};
        Object.keys(localBad).forEach((name) => { errs[name.split(":")[0]] = localBad[name]; });
        setEntryErrs(errs);
        return;
      }
      setFinishNote(e.code === "quota" ? "The AI's daily requests are used up — opening your ledger with the basic checks." : "Couldn't reach the AI — opening your ledger with the basic checks.");
      setTimeout(done, 1600);
    } finally { setCheckingEntries(false); }
  };

  return (
    <div className="paper-bg" style={{
      fontFamily: "'Source Sans 3', sans-serif", minHeight: "100vh",
      display: "flex", alignItems: phone ? "flex-start" : "center", justifyContent: "center",
      padding: phone ? "34px 16px 44px" : "24px"
    }}>
      <style>{GLOBAL_CSS}</style>
      <div style={{ width: "100%", maxWidth: 470 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 18 }}>
          <Wallet size={19} color="#1F2328" />
          <span style={{ fontFamily: "'Source Sans 3', sans-serif", color: "#1F2328", fontSize: 20, fontWeight: 600, lineHeight: 1 }}>Ledger</span>
          <div className="squiggle" style={{ width: 54, marginTop: 5, opacity: .85 }} />
        </div>
        <StorageWarning message={storageWarning} onDismiss={dismissStorageWarning} />

        <div style={{ display: "flex", gap: 6, marginBottom: 14, alignItems: "center" }}>
          {[1, 2].map((n) => (
            <span key={n} style={{ width: n === step ? 20 : 8, height: 8, borderRadius: 4, background: n === step ? "#1F5C46" : "#C3C9D0", transition: "width .2s ease" }} />
          ))}
          <span style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#6B737C", marginLeft: 4 }}>
            {step === 1 ? "Your budget" : "Money already gone"}
          </span>
        </div>

        {step === 1 && (
          <Card className="fade-in">
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#1F2328", width: "fit-content" }}>
              {firstRun ? "First things first" : "Let's re-do this"}
            </div>
            <h1 style={{ fontFamily: "'Source Sans 3', sans-serif", fontWeight: 600, fontSize: phone ? 22 : 26, color: "#1F2328", margin: "2px 0 0" }}>
              {firstRun ? "Set up your ledger" : "Redo your setup"}
            </h1>
            <div className="squiggle" style={{ width: 110, marginTop: 7 }} />

            <div className="scrap" style={{ background: "#F6F7F8", border: "1px solid #DDE1E5", borderRadius: 6, padding: "12px 16px", marginTop: 16 }}>
              <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600 }}>Today is</div>
              <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 19, color: "#1F2328", fontWeight: 600, marginTop: 1 }}>{prettyDate}</div>
              <div style={{ fontSize: 13, color: "#6B737C", marginTop: 3 }}>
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
              <div className="fade-in" style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#3F6E52", marginTop: 10, }}>
                That's about {currencyContext.fmt(dailyAllowance)} a day for the {daysLeft} days left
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
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#6B737C", marginTop: 10, textAlign: "center" }}>
              You can change this anytime in settings
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card className="fade-in">
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#1F2328", width: "fit-content" }}>Page two</div>
            <h1 style={{ fontFamily: "'Source Sans 3', sans-serif", fontWeight: 600, fontSize: phone ? 22 : 26, color: "#1F2328", margin: "2px 0 0" }}>What's already spent?</h1>
            <div className="squiggle" style={{ width: 110, marginTop: 7 }} />
            <div style={{ color: "#4B535C", fontSize: 14, marginTop: 8 }}>
              Since the 1st — coffee, rent, that thing on Friday. Jot down whatever's already been paid for, and before the ledger opens the AI gives each entry a quick reality check.
            </div>

            <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: phone ? "1fr" : "1fr 1fr", gap: 12 }}>
                <NumField label="Amount" value={amount} onChange={setAmount} placeholder="0.00"
                  onKeyDown={(e) => { if (e.key === "Enter") addEntry(); }} />
                <label style={{ display: "block", fontSize: 13.5, color: "#4B535C", fontWeight: 600 }}>When?
                  <input type="date" value={date} min={monthStartStr} max={todayStr}
                    onChange={(e) => setDate(e.target.value)} style={inputStyle()} />
                </label>
              </div>
              <div>
                <div style={{ fontSize: 13.5, color: "#4B535C", fontWeight: 600, marginBottom: 8 }}>Category</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {cats.map((c) => (
                    <button key={c} onClick={() => setCategory(c)} style={{
                      padding: "6px 12px", fontSize: 13, cursor: "pointer",
                      borderRadius: category === c ? 6 : 6,
                      border: category === c ? "1.5px solid transparent" : "1px solid #C3C9D0",
                      background: category === c ? catColor(c) : "transparent",
                      color: category === c ? "#fff" : "#4B535C", fontWeight: 600,
                      transition: "transform .12s ease, background .12s ease"
                    }}>{c}</button>
                  ))}
                </div>
              </div>
              <label style={{ display: "block", fontSize: 13.5, color: "#4B535C", fontWeight: 600 }}>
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
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", rowGap: 2, gap: 10, padding: "8px 0", borderBottom: "1px solid #E3E6E9", fontSize: 14 }}>
                      <div>
                        <span style={{ color: "#1F2328" }}>{e.category}</span>
                        {e.note && <span style={{ color: "#6B737C" }}> — {e.note}</span>}
                      </div>
                      <div style={{ display: "flex", gap: 10, color: "#4B535C", alignItems: "center" }}>
                        <span>{e.date}</span>
                        <span style={{ fontVariantNumeric: "tabular-nums", color: "#1F2328" }}>{currencyContext.fmt2(Number(e.amount))}</span>
                        <button onClick={() => setEntries((prev) => prev.filter((x) => x.id !== e.id))} style={iconBtnStyle} aria-label="remove entry"><Trash2 size={13} /></button>
                      </div>
                    </div>
                    {entryErrs[e.id] && <AiFieldError err={entryErrs[e.id]} />}
                  </React.Fragment>
                ))}
                <div className="scrap" style={{ background: "#F6F7F8", border: "1px solid #DDE1E5", borderRadius: 6, padding: "10px 14px", marginTop: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                    <span style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600 }}>So far this month</span>
                    <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 17, color: "#1F2328" }}>{currencyContext.fmt2(total)}</span>
                  </div>
                  {budgetNum > 0 && (
                    <>
                      <div style={{ height: 9, background: "#E9ECEF", borderRadius: 6, marginTop: 8, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${Math.min(100, (total / budgetNum) * 100)}%`, background: total > budgetNum ? "#A23E34" : "#3F6E52", borderRadius: 6 }} />
                      </div>
                      <div style={{ fontSize: 12.5, color: "#6B737C", marginTop: 5 }}>
                        {currencyContext.fmt2(total)} of your {currencyContext.fmt(budgetNum)} budget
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
export { Onboarding };
