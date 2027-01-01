import { useEffect, useState } from "react";
import { aiMonthReview } from "../../ai.js";
import { categoryTotals, computeRisk, getMonthExpenses, localDateString, monthLabel, sameMonth, sum, toDisplayCurrency } from "../finance/calculations.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function buildReviewPayload(expenses, goals, settings, income = [], currency = "USD", rate = 1) {
  const now = new Date();
  const money = (amount) => r2(toDisplayCurrency(amount, currency, rate));
  const risk = computeRisk(expenses, settings);
  const totals = categoryTotals(getMonthExpenses(expenses, now));
  const recent = [...expenses]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 30)
    .map((e) => ({ d: e.date, c: e.category, a: money(e.amount), n: (e.note || "").slice(0, 60) }));
  return {
    today: localDateString(now),
    month: monthLabel(now),
    currency,
    budget: money(risk.budget),
    spent: money(risk.spent),
    projected: money(risk.projected),
    pacePct: Math.round(risk.pct),
    day: risk.day,
    daysInMonth: risk.totalDays,
    dailyRate: money(risk.dailyRate),
    categories: Object.fromEntries(Object.entries(totals).filter(([, v]) => v > 0).map(([k, v]) => [k, money(v)])),
    goals: goals.map((g) => ({
      name: g.name, saved: money(g.savedAmount), target: money(g.targetAmount),
      monthly: money(g.monthlyContribution), deadline: g.deadline
    })),
    ...(income.length ? {
      income: {
        totalThisMonth: money(sum(getMonthExpenses(income, now), "amount")),
        sources: Object.fromEntries(Object.entries(income.reduce((acc, e) => {
          if (sameMonth(e.date, now)) acc[e.source] = (acc[e.source] || 0) + Number(e.amount);
          return acc;
        }, {})).map(([source, amount]) => [source, money(amount)])),
        recent: [...income].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8).map((e) => ({ d: e.date, s: e.source, a: money(e.amount) }))
      }
    } : {}),
    recent
  };
}

// Share one cached review so dashboard and insight text stays consistent.
function useAiReview(expenses, goals, settings, income = [], currency = "USD", rate = 1) {
  const [st, setSt] = useState({ state: "idle", data: null });
  useEffect(() => {
    if (!expenses.length) { setSt({ state: "empty", data: null }); return; }
    let alive = true;
    setSt((prev) => (prev.data ? { ...prev, stale: true } : { state: "loading", data: null }));
    const payload = buildReviewPayload(expenses, goals, settings, income, currency, rate);
    const t = setTimeout(() => {
      aiMonthReview(payload)
        .then((r) => { if (alive) setSt({ state: "ok", data: r, cached: r.cached }); })
        .catch((e) => { if (alive) setSt({ state: e.code === "quota" ? "quota" : "offline", data: null, message: e.message }); });
    }, 450);
    return () => { alive = false; clearTimeout(t); };
  }, [expenses, goals, settings, income, currency, rate]);
  return st;
}
export { buildReviewPayload, useAiReview };
