import { useMemo } from "react";
import { Info, TrendingUp } from "lucide-react";
import { AiBusyLine, AiFieldError, AiQuotaNote, Card, SectionTitle, ToneBadge } from "../../components/ui.jsx";
import { detectTrends } from "./detectTrends.js";
import { useAiReview } from "./useAiReview.js";
import { useCurrency } from "../finance/CurrencyContext.jsx";

function InsightsView({ expenses, goals, settings, income }) {
  const { currency, rate } = useCurrency();
  const review = useAiReview(expenses, goals, settings, income, currency, rate);
  const trends = useMemo(() => detectTrends(expenses, income, new Date(), currency, rate), [expenses, income, currency, rate]);
  const aiNotes = review.state === "ok" ? (review.data?.notes || []) : null;
  const sevBadge = (s) => (s === "high" ? "worth attention" : s === "moderate" ? "keep an eye" : "fyi");
  const sevTone = (s) => (s === "high" ? "high" : s === "moderate" ? "moderate" : "low");

  return (
    <div>
      <SectionTitle title="Insights" sub="The AI reads your ledger and tells you what it sees. The more you write down, the sharper it gets." />
      {expenses.length === 0 && (
        <Card style={{ color: "#6B737C", textAlign: "center", padding: 40 }}>
          <Info size={22} style={{ marginBottom: 8 }} />
          <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14 }}>Nothing logged yet — the AI needs something to read.</div>
        </Card>
      )}
      {expenses.length > 0 && review.state === "loading" && (
        <Card style={{ marginBottom: 14 }}>
          <AiBusyLine text="the AI is reading your ledger…" />
        </Card>
      )}
      {expenses.length > 0 && (review.state === "quota" || review.state === "offline") && (
        <div style={{ marginBottom: 14 }}><AiQuotaNote state={review.state} message={review.message} /></div>
      )}
      {expenses.length > 0 && aiNotes && (
        <div className="rise d1" style={{ display: "grid", gap: 14 }}>
          {review.data.summary && (
            <Card className="fade-in">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6, marginBottom: 5 }}>
                <span style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#1F2328", fontWeight: 700, width: "fit-content" }}>The month, in the AI's words</span>
                {review.cached && <span style={{ fontSize: 11.5, color: "#6B737C" }}>from earlier today</span>}
              </div>
              <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 15.5, color: "#1F2328", lineHeight: 1.55 }}>{review.data.summary}</div>
            </Card>
          )}
          {aiNotes.map((t, i) => (
            <Card key={i} className="fade-in">
              <div style={{ display: "flex", gap: 12 }}>
                <TrendingUp size={20} color="#1F5C46" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 17, color: "#1F2328", fontWeight: 600 }}>{t.title}</div>
                    <ToneBadge tone={sevTone(t.severity)}>{sevBadge(t.severity)}</ToneBadge>
                  </div>
                  <div style={{ fontSize: 14, color: "#4B535C", marginTop: 4 }}>{t.detail}</div>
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
                <TrendingUp size={20} color="#1F5C46" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 17, color: "#1F2328", fontWeight: 600 }}>{t.title}</div>
                  <div style={{ fontSize: 14, color: "#4B535C", marginTop: 4 }}>{t.detail}</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
export { InsightsView };
