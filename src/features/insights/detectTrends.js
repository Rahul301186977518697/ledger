import { DAY_MS, categoryTotals, fmt, getMonthExpenses, sum, toBaseCurrency } from "../finance/calculations.js";

function detectTrends(expenses, income = [], now = new Date(), currency = "USD", rate = 1) {
  const money = (amount) => fmt(amount, currency, rate);
  const trends = [];
  const thisMonth = getMonthExpenses(expenses, now);
  const lastMonthRef = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = getMonthExpenses(expenses, lastMonthRef);

  const wd = { spend: 0, days: 0 };
  const we = { spend: 0, days: 0 };
  for (let day = 1; day <= now.getDate(); day++) {
    const date = new Date(now.getFullYear(), now.getMonth(), day);
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    (isWeekend ? we : wd).days += 1;
  }
  thisMonth.forEach((e) => {
    const d = new Date(e.date + "T00:00:00");
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;
    (isWeekend ? we : wd).spend += Number(e.amount);
  });
  const wdAvg = wd.days ? wd.spend / wd.days : 0;
  const weAvg = we.days ? we.spend / we.days : 0;
  if (weAvg > 0 && wdAvg > 0 && weAvg > wdAvg * 1.3) {
    trends.push({
      type: "pattern", severity: "moderate", title: "Weekends cost more",
      detail: `You average ${money(weAvg)}/day on weekends versus ${money(wdAvg)}/day on weekdays this month.`
    });
  }

  const curCat = categoryTotals(thisMonth);
  const prevCat = categoryTotals(lastMonth);
  [...new Set([...Object.keys(prevCat), ...Object.keys(curCat)])].forEach((c) => {
    if (prevCat[c] > 20 && curCat[c] > prevCat[c] * 1.25) {
      const change = Math.round(((curCat[c] - prevCat[c]) / prevCat[c]) * 100);
      trends.push({
        type: "category", severity: "moderate", title: `${c} spending is climbing`,
        detail: `Up ${change}% versus last month (${money(prevCat[c])} → ${money(curCat[c])}).`
      });
    }
  });

  const inTotal = sum(getMonthExpenses(income, now), "amount");
  if (inTotal > 0) {
    const net = inTotal - sum(thisMonth, "amount");
    trends.push({
      type: "pattern", severity: net < 0 ? "moderate" : "low",
      title: net < 0 ? "Spending is outpacing money in" : `Keeping about ${Math.round((Math.max(0, net) / inTotal) * 100)}% of what comes in`,
      detail: `${money(inTotal)} came in this month and ${money(sum(thisMonth, "amount"))} went out — a net of ${net < 0 ? money(net) : "+" + money(net)} so far.`
    });
  }

  const small = thisMonth.filter((e) => Number(e.amount) < toBaseCurrency(10, currency, rate));
  const smallSum = sum(small, "amount");
  if (small.length >= 8) {
    trends.push({
      type: "habit", severity: "low", title: "Small purchases are adding up",
      detail: `${small.length} purchases under ${money(toBaseCurrency(10, currency, rate))} this month total ${money(smallSum)}.`
    });
  }

  const uniqueDays = [...new Set(thisMonth.map((e) => e.date))].sort();
  let streak = 0, maxStreak = 0;
  for (let i = 0; i < uniqueDays.length; i++) {
    if (i === 0) { streak = 1; }
    else {
      const prev = new Date(uniqueDays[i - 1] + "T00:00:00");
      const cur = new Date(uniqueDays[i] + "T00:00:00");
      streak = (cur - prev === DAY_MS) ? streak + 1 : 1;
    }
    maxStreak = Math.max(maxStreak, streak);
  }
  if (maxStreak >= 6) {
    trends.push({
      type: "habit", severity: "low", title: "Daily spending streak",
      detail: `You've logged an expense on ${maxStreak} consecutive days this month.`
    });
  }

  if (trends.length === 0) {
    trends.push({ type: "ok", severity: "low", title: "No unusual patterns yet", detail: "Keep logging expenses — patterns become clearer after a few weeks of data." });
  }
  return trends;
}
export { detectTrends };
