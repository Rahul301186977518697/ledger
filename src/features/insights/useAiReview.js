import { useEffect, useState } from "react";
import { aiMonthReview } from "../../ai.js";
import { categoryTotals, computeRisk, getMonthExpenses, localDateString, monthLabel, sameMonth, sum } from "../finance/calculations.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function buildReviewPayload(expenses, goals, settings, income = []) {
  const now = new Date();
  const risk = computeRisk(expenses, settings);
  const totals = categoryTotals(getMonthExpenses(expenses, now));
  const recent = [...expenses]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 30)
    .map((e) => ({ d: e.date, c: e.category, a: r2(e.amount), n: (e.note || "").slice(0, 60) }));
  return {
    today: localDateString(now),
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
export { buildReviewPayload, useAiReview };
