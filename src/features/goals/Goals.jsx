import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, PlusCircle, Trash2 } from "lucide-react";
import { aiValidate } from "../../ai.js";
import { AiFieldError, Card, SectionTitle, ToneBadge, btnStyle, inputStyle, labelStyle, iconBtnStyle } from "../../components/ui.jsx";
import { computeGoalStatus, fmt, uid } from "../finance/calculations.js";
import { localSanity } from "../expenses/localSanity.js";
import { useMedia } from "../../hooks/useMedia.js";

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
                  <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 19, color: "#1F2328", fontWeight: 600 }}>{g.name}</div>
                  <div style={{ fontSize: 13.5, color: "#4B535C", marginTop: 3 }}>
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
              <div style={{ height: 9, background: "#E9ECEF", borderRadius: 6, marginTop: 14, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${s.pct}%`, background: "#3F6E52", borderRadius: 6 }} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: phone ? "1fr" : "1fr 1fr 1fr", gap: 12, marginTop: 14, fontSize: 13.5 }}>
                <div><div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#4B535C", fontWeight: 600 }}>Needed / month</div><div style={{ fontVariantNumeric: "tabular-nums", color: "#1F2328" }}>{fmt(s.requiredMonthly)}</div></div>
                <div><div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#4B535C", fontWeight: 600 }}>Putting in / month</div>
                  <input type="number" value={g.monthlyContribution} onChange={(e) => { updateGoal(g.id, { monthlyContribution: Number(e.target.value) }); setContribErr(null); }}
                    onBlur={() => checkContribution(g)}
                    style={{ ...inputStyle(), marginTop: 2, padding: "5px 8px", fontVariantNumeric: "tabular-nums" }} />
                  {contribErr && contribErr.id === g.id && <AiFieldError err={contribErr} />}
                </div>
                <div><div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#4B535C", fontWeight: 600 }}>Months left</div><div style={{ fontVariantNumeric: "tabular-nums", color: "#1F2328" }}>{s.monthsLeft.toFixed(1)}</div></div>
              </div>
              {!s.onTrack && (
                <div className="sticky" style={{ marginTop: 14, fontSize: 13.5, color: "#7A4E00", padding: "10px 13px" }}>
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
export { Goals };
