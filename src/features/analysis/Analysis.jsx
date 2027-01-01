import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TrendingUp } from "lucide-react";
import { Card, SectionTitle } from "../../components/ui.jsx";
import { categoryTotals, catColor, daysInMonth, getMonthExpenses, monthLabel } from "../finance/calculations.js";
import { detectTrends } from "../insights/detectTrends.js";
import { useAiReview } from "../insights/useAiReview.js";
import { useMedia } from "../../hooks/useMedia.js";
import { useCurrency } from "../finance/CurrencyContext.jsx";

function Analysis({ expenses, goals, settings, income }) {
  const { currency, rate, fmt } = useCurrency();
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

  const trends = detectTrends(expenses, income, new Date(), currency, rate);
  const narrow = useMedia("(max-width: 880px)");
  const review = useAiReview(expenses, goals, settings, income, currency, rate);
  const cap = (k) => (review.state === "ok" ? review.data?.captions?.[k] : null) || null;
  const spotted = review.state === "ok" && review.data?.notes?.length ? review.data.notes : trends;
  const capStyle = { fontFamily: "'Source Sans 3', sans-serif", fontSize: 13, color: "#6B737C", margin: "-4px 0 8px" };

  return (
    <div>
      <SectionTitle title="Spending patterns" sub={monthLabel(new Date())} />
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 18, marginBottom: 18 }}>
        <Card className="rise d1">
          <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>By category</div>
          {cap("category") && <div className="fade-in" style={capStyle}>{cap("category")}</div>}
          {pieData.length === 0 ? <div style={{ color: "#6B737C", fontSize: 14 }}>No data yet this month.</div> : (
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
          <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>Month so far</div>
          {cap("trend") && <div className="fade-in" style={{ ...capStyle, marginTop: -4, marginBottom: 0 }}>{cap("trend")}</div>}
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={lineData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E3E6E9" />
              <XAxis dataKey="day" fontSize={11} tick={{ fill: "#6B737C" }} />
              <YAxis fontSize={11} tick={{ fill: "#6B737C" }} tickFormatter={(v) => fmt(v)} />
              <Tooltip formatter={(v) => fmt(v)} labelFormatter={(l) => `Day ${l}`} />
              <Line type="monotone" dataKey="cumulative" stroke="#1F5C46" strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card className="rise d3" style={{ marginBottom: 18 }}>
        <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>Day by day</div>
        {cap("daily") && <div className="fade-in" style={{ ...capStyle, marginTop: -4, marginBottom: 0 }}>{cap("daily")}</div>}
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={lineData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E3E6E9" />
            <XAxis dataKey="day" fontSize={11} tick={{ fill: "#6B737C" }} />
            <YAxis fontSize={11} tick={{ fill: "#6B737C" }} tickFormatter={(v) => fmt(v)} />
            <Tooltip formatter={(v) => fmt(v)} labelFormatter={(l) => `Day ${l}`} />
            <Bar dataKey="spend" fill="#4C6B72" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <Card className="rise d4">
        <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#4B535C", fontWeight: 600, marginBottom: 8, lineHeight: 1.1 }}>
          {review.state === "ok" && review.data?.notes?.length ? "Patterns the AI spotted" : "Patterns I spotted"}
        </div>
        {spotted.map((t, i) => (
          <div key={i} style={{ display: "flex", gap: 10, padding: "10px 0", borderBottom: i < spotted.length - 1 ? "1px solid #E3E6E9" : "none" }}>
            <TrendingUp size={16} color="#1F5C46" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 14, color: "#1F2328", fontWeight: 600 }}>{t.title}</div>
              <div style={{ fontSize: 13, color: "#4B535C", marginTop: 2 }}>{t.detail}</div>
            </div>
          </div>
        ))}
        {(review.state === "quota" || review.state === "offline") && (
          <div style={{ fontSize: 12.5, color: "#6B737C", marginTop: 8 }}>
            {review.state === "quota" ? "The AI's daily requests are used up — these are the built-in patterns." : "The AI is unreachable right now — these are the built-in patterns."}
          </div>
        )}
      </Card>
    </div>
  );
}
export { Analysis };
