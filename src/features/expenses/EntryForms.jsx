import { useState } from "react";
import { CheckCircle2, Loader2, PlusCircle, TrendingDown, TrendingUp } from "lucide-react";
import { aiValidate } from "../../ai.js";
import { AiFieldError, Card, NumField, SectionTitle, btnStyle, inputStyle, iconBtnStyle } from "../../components/ui.jsx";
import { CATEGORIES, SOURCES, catColor, localDateString, uid } from "../finance/calculations.js";
import { localSanity } from "./localSanity.js";
import { useCurrency } from "../finance/CurrencyContext.jsx";

function AddExpense({ addExpense, addIncome, cats, mode, setMode }) {
  const currency = useCurrency();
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
        ? <IncomeForm addIncome={addIncome} currency={currency} />
        : <ExpenseForm addExpense={addExpense} cats={cats} currency={currency} />}
    </div>
  );
}

function modeBtn(selected) {
  return {
    display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, cursor: "pointer",
    padding: "9px 16px",
    borderRadius: selected ? 6 : 6,
    border: selected ? "1.5px solid transparent" : "1px solid #C3C9D0",
    background: selected ? "#1F5C46" : "transparent",
    color: selected ? "#FFFFFF" : "#4B535C",
    transition: "transform .12s ease, background .12s ease"
  };
}

function ExpenseForm({ addExpense, cats, currency }) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [date, setDate] = useState(() => localDateString());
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
      addExpense({ id: uid(), amount: currency.toBase(amt), category, date, note: note.trim() });
      setAmount(""); setNote("");
      setConfirm(true);
      setTimeout(() => setConfirm(false), 1800);
    };
    try {
      const { results } = await aiValidate(fields, { currency: currency.currency });
      const bad = Object.fromEntries(Object.entries(results).filter(([, r]) => r.verdict === "reject"));
      if (Object.keys(bad).length) { setErrs(bad); return; }
      saveIt();
    } catch (e) {
      // Keep local checks as the offline fallback.
      const localBad = localSanity(fields, currency.currency);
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
            <div style={{ fontSize: 13.5, color: "#4B535C", fontWeight: 600, marginBottom: 8 }}>Category</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {cats.map((c) => (
                <button key={c} onClick={() => setCategory(c)} style={{
                  padding: "7px 13px", fontSize: 13.5, cursor: "pointer",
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
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle()} />
          </label>
          <label style={{ display: "block", fontSize: 13.5, color: "#4B535C", fontWeight: 600 }}>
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

function IncomeForm({ addIncome, currency }) {
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("");
  const [other, setOther] = useState("");
  const [date, setDate] = useState(() => localDateString());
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
      addIncome({ id: uid(), source: finalSource, amount: currency.toBase(amt), date, note: note.trim() });
      setAmount(""); setNote(""); setOther(""); setSource("");
      setConfirm(true);
      setTimeout(() => setConfirm(false), 1800);
    };
    try {
      const { results } = await aiValidate(fields, { currency: currency.currency });
      const bad = Object.fromEntries(Object.entries(results).filter(([, r]) => r.verdict === "reject"));
      if (Object.keys(bad).length) { setErrs(bad); return; }
      saveIt();
    } catch (e) {
      // Keep local checks as the offline fallback.
      const localBad = localSanity(fields, currency.currency);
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
          <div style={{ fontSize: 13.5, color: "#4B535C", fontWeight: 600, marginBottom: 8 }}>Where did it come from?</div>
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
        <label style={{ display: "block", fontSize: 13.5, color: "#4B535C", fontWeight: 600 }}>
          Date received
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle()} />
        </label>
        <label style={{ display: "block", fontSize: 13.5, color: "#4B535C", fontWeight: 600 }}>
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
export { AddExpense };
