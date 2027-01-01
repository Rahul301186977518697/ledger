import { useMemo } from "react";
import { ArrowRight, CheckCircle2, AlertTriangle, PlusCircle, Trash2, TrendingUp } from "lucide-react";
import { Card, SectionTitle, ToneBadge, btnStyle, iconBtnStyle, AiBusyLine, AiQuotaNote } from "../../components/ui.jsx";
import { computeRisk, categoryTotals, getMonthExpenses, monthLabel, catColor, sum } from "../finance/calculations.js";
import { detectTrends } from "../insights/detectTrends.js";
import { useAiReview } from "../insights/useAiReview.js";
import { useMedia } from "../../hooks/useMedia.js";
import { useCurrency } from "../finance/CurrencyContext.jsx";

function MoneyInStrip({ income, spent, onAdd, removeIncome }) {
  const { fmt, fmt2 } = useCurrency();
  const total = sum(getMonthExpenses(income, new Date()), "amount");
  const recent = [...income].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);
  const net = total - spent;
  return (
    <Card className="rise d3" style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "flex-start" }}>
        <div style={{ flexShrink: 0, minWidth: 150 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <TrendingUp size={16} color="#3F6E52" />
            <span style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, lineHeight: 1.1 }}>money in</span>
          </div>
          <div style={{ fontVariantNumeric: "tabular-nums", fontSize: 26, color: "#1F2328", marginTop: 3 }}>{fmt(total)}</div>
          <div style={{ fontSize: 12.5, color: "#6B737C" }}>logged this month</div>
          {income.length > 0 && (
            <div style={{ fontSize: 13, color: net < 0 ? "#8C3323" : "#3F6E52", marginTop: 4 }}>
              after spending, net {net < 0 ? fmt(net) : "+" + fmt(net)}
            </div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 220 }}>
          {recent.length === 0 ? (
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#6B737C", padding: "4px 0 8px" }}>
              nothing logged in yet — salary, refunds, gifts, side gigs all count.
            </div>
          ) : (
            recent.map((e) => (
              <div key={e.id} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "6px 0", borderBottom: "1px solid #E3E6E9", fontSize: 13.5 }}>
                <span style={{ color: "#1F2328", fontWeight: 600, flexShrink: 0 }}>{e.source}</span>
                {e.note && <span style={{ color: "#6B737C", overflowWrap: "anywhere" }}>— {e.note}</span>}
                <span style={{ marginLeft: "auto", color: "#4B535C", flexShrink: 0 }}>{e.date}</span>
                <span style={{ fontVariantNumeric: "tabular-nums", color: "#3F6E52", flexShrink: 0 }}>+{fmt2(Number(e.amount))}</span>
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
  const { currency, rate, fmt, fmt2 } = useCurrency();
  const risk = useMemo(() => computeRisk(expenses, settings), [expenses, settings]);
  const trends = useMemo(() => detectTrends(expenses, income, new Date(), currency, rate), [expenses, income, currency, rate]);
  const totals = useMemo(() => categoryTotals(getMonthExpenses(expenses)), [expenses]);
  const topCats = Object.entries(totals).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const recent = [...expenses].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
  const narrow = useMedia("(max-width: 880px)");
  const review = useAiReview(expenses, goals, settings, income, currency, rate);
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
          {(review.state === "quota" || review.state === "offline") && <AiQuotaNote state={review.state} message={review.message} />}
          {review.state === "ok" && review.data?.summary && (
            <div className="fade-in">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6, marginBottom: 5 }}>
                <span style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#1F2328", fontWeight: 700, width: "fit-content" }}>the AI's read</span>
                {review.cached && <span style={{ fontSize: 11.5, color: "#6B737C" }}>from earlier today</span>}
              </div>
              <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 15.5, color: "#1F2328", lineHeight: 1.55 }}>{review.data.summary}</div>
            </div>
          )}
          {review.state === "empty" && (
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", color: "#6B737C", fontSize: 14 }}>Log a few expenses and the AI will start weighing in here.</div>
          )}
        </Card>
      )}
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.3fr 1fr", gap: 18, marginBottom: 18 }}>
        <Card className="rise d1">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, lineHeight: 1 }}>spent so far</div>
              <div style={{ fontVariantNumeric: "tabular-nums", fontSize: 34, color: "#1F2328", marginTop: 4 }}>{fmt(risk.spent)}</div>
              {risk.budget > 0 && <div style={{ color: "#4B535C", fontSize: 13.5, marginTop: 4 }}>of {fmt(risk.budget)} budget · day {risk.day} of {risk.totalDays}</div>}
            </div>
            <ToneBadge tone={toneForLevel}>
              {risk.level === "over" || risk.level === "high" ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
              {levelText}
            </ToneBadge>
          </div>
          {risk.budget > 0 && (
            <>
              <div style={{ height: 11, background: "#E9ECEF", borderRadius: 6, marginTop: 16, overflow: "hidden" }}>
                <div style={{
                  height: "100%", width: `${Math.min(100, (risk.spent / risk.budget) * 100)}%`,
                  background: risk.level === "over" ? "#A23E34" : risk.level === "high" ? "#C77B4F" : risk.level === "moderate" ? "#1F5C46" : "#3F6E52",
                  borderRadius: 6, transition: "width .4s"
                }} />
              </div>
              <div style={{ fontSize: 13.5, color: "#4B535C", marginTop: 10 }}>
                At today's pace, this month projects to <strong style={{ color: "#1F2328" }}>{fmt(risk.projected)}</strong>
                {risk.budget > 0 && ` (${Math.round(risk.pct)}% of budget)`}.
              </div>
            </>
          )}
          {risk.budget === 0 && (
            <button onClick={() => setTab("settings")} style={btnStyle("outline")}>Set a monthly budget <ArrowRight size={14} /></button>
          )}
        </Card>

        <Card className="rise d2">
          <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>where it went</div>
          {topCats.length === 0 && <div style={{ fontFamily: "'Source Sans 3', sans-serif", color: "#6B737C", fontSize: 14 }}>Nothing logged yet this month.</div>}
          {topCats.map(([c, v]) => (
            <div key={c} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 9 }}>
              <span style={{ width: 10, height: 10, borderRadius: 6, background: catColor(c), flexShrink: 0, }} />
              <span style={{ fontSize: 14, color: "#1F2328", flex: 1 }}>{c}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 14, color: "#4B535C" }}>{fmt(v)}</span>
            </div>
          ))}
        </Card>
      </div>

      <MoneyInStrip income={income} spent={risk.spent} onAdd={() => goAdd("income")} removeIncome={removeIncome} />

      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 18 }}>
        <Card className="rise d4">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, lineHeight: 1.1 }}>latest entries</div>
            <button onClick={() => goAdd("expense")} style={{ ...btnStyle("ghost"), padding: "4px 10px" }}>Add <PlusCircle size={14} /></button>
          </div>
          {recent.length === 0 && <div style={{ fontFamily: "'Source Sans 3', sans-serif", color: "#6B737C", fontSize: 14 }}>Nothing here yet — write down your first one.</div>}
          {recent.map((e) => (
            <div key={e.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", rowGap: 2, gap: 10, padding: "8px 0", borderBottom: "1px solid #E3E6E9", fontSize: 14 }}>
              <div>
                <span style={{ color: "#1F2328" }}>{e.category}</span>
                {e.note && <span style={{ color: "#6B737C" }}> — {e.note}</span>}
              </div>
              <div style={{ display: "flex", gap: 10, color: "#4B535C" }}>
                <span>{e.date}</span>
                <span style={{ fontVariantNumeric: "tabular-nums", color: "#1F2328" }}>{fmt2(Number(e.amount))}</span>
              </div>
            </div>
          ))}
        </Card>

        <Card className="rise d5">
          <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>
            {review.state === "ok" && review.data?.notes?.length ? "things the AI noticed" : "things I noticed"}
          </div>
          {noticed.map((t, i) => (
            <div key={i} style={{ display: "flex", gap: 10, padding: "9px 0", borderBottom: i < noticed.length - 1 ? "1px solid #E3E6E9" : "none" }}>
              <TrendingUp size={16} color="#1F5C46" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 14, color: "#1F2328", fontWeight: 600 }}>{t.title}</div>
                <div style={{ fontSize: 13, color: "#4B535C", marginTop: 2 }}>{t.detail}</div>
              </div>
            </div>
          ))}
          <button onClick={() => setTab("insights")} style={{ ...btnStyle("ghost"), marginTop: 10, padding: "4px 0" }}>See all insights <ArrowRight size={14} /></button>
        </Card>
      </div>
    </div>
  );
}
export { Dashboard };
