const CATEGORIES = ["Food", "Transport", "Housing", "Bills", "Shopping", "Entertainment", "Health", "Other"];

const CATEGORY_COLOR = {
  Food: "#1F5C46", Transport: "#4C6B72", Housing: "#6B5B95", Bills: "#A23E34",
  Shopping: "#C77B4F", Entertainment: "#3F6E52", Health: "#7A8C5C", Other: "#6B737C"
};

const SOURCES = ["Salary", "Side hustle", "Refund", "Gift", "Interest", "Other"];

/* colors for user-added categories — picked by name hash so a category keeps
   its color across visits even if the list order changes */
const CUSTOM_PALETTE = ["#5B7A9C", "#9C5B7A", "#5C8A7A", "#8A6B9C", "#9C7A5B", "#6B8A5C", "#8A5B5B", "#5B6B8A"];
function strHash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}
const catColor = (c) => CATEGORY_COLOR[c] || CUSTOM_PALETTE[strHash(c) % CUSTOM_PALETTE.length];

const DAY_MS = 86400000;

const uid = () => Math.random().toString(36).slice(2, 10);
const currencyFactor = (currency, usdToInr) => {
  if (currency !== "INR") return 1;
  if (!Number.isFinite(usdToInr) || usdToInr <= 0) throw new RangeError("A positive USD/INR rate is required.");
  return usdToInr;
};
const toDisplayCurrency = (amount, currency = "USD", usdToInr = 1) => Number(amount) * currencyFactor(currency, usdToInr);
const toBaseCurrency = (amount, currency = "USD", usdToInr = 1) => Number(amount) / currencyFactor(currency, usdToInr);
const fmt = (n, currency = "USD", usdToInr = 1) => new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
  style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0
}).format(Math.round(toDisplayCurrency(n, currency, usdToInr)));
const fmt2 = (n, currency = "USD", usdToInr = 1) => new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
  style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2
}).format(toDisplayCurrency(n, currency, usdToInr));
const daysInMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const localDateString = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const sameMonth = (dateStr, ref) => {
  const d = new Date(dateStr + "T00:00:00");
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
};
const monthLabel = (d) => d.toLocaleString(undefined, { month: "long", year: "numeric" });
const sum = (arr, key) => arr.reduce((s, x) => s + (Number(x[key]) || 0), 0);

function getMonthExpenses(expenses, ref = new Date()) {
  return expenses.filter((e) => sameMonth(e.date, ref));
}

function categoryTotals(expenses) {
  const totals = {};
  CATEGORIES.forEach((c) => (totals[c] = 0));
  expenses.forEach((e) => { totals[e.category] = (totals[e.category] || 0) + Number(e.amount); });
  return totals;
}

function computeRisk(expenses, settings, now = new Date()) {
  const monthExp = getMonthExpenses(expenses, now);
  const spent = sum(monthExp, "amount");
  const day = now.getDate();
  const totalDays = daysInMonth(now);
  const dailyRate = day > 0 ? spent / day : 0;
  const projected = dailyRate * totalDays;
  const budget = Number(settings.monthlyBudget) || 0;
  const pct = budget > 0 ? (projected / budget) * 100 : 0;
  const remaining = budget - spent;
  let level = "low";
  if (budget > 0) {
    if (spent > budget) level = "over";
    else if (pct >= 100) level = "high";
    else if (pct >= 80) level = "moderate";
    else level = "low";
  } else {
    level = "unset";
  }
  return { spent, projected, budget, pct, dailyRate, remaining, day, totalDays, level };
}

function computeGoalStatus(goal, now = new Date()) {
  const deadline = new Date(goal.deadline + "T00:00:00");
  const monthsLeft = Math.max(0.25, (deadline - now) / (DAY_MS * 30.44));
  const remaining = Math.max(0, Number(goal.targetAmount) - Number(goal.savedAmount));
  const requiredMonthly = remaining / monthsLeft;
  const contribution = Number(goal.monthlyContribution) || 0;
  const onTrack = remaining === 0 || contribution >= requiredMonthly * 0.97;
  const pct = goal.targetAmount > 0 ? Math.min(100, (goal.savedAmount / goal.targetAmount) * 100) : 0;
  const monthsToFinish = contribution > 0 ? remaining / contribution : Infinity;
  return { remaining, monthsLeft, requiredMonthly, onTrack, pct, monthsToFinish };
}


export { CATEGORIES, CATEGORY_COLOR, CUSTOM_PALETTE, DAY_MS, SOURCES, catColor, categoryTotals, computeGoalStatus, computeRisk, daysInMonth, fmt, fmt2, getMonthExpenses, localDateString, monthLabel, sameMonth, strHash, sum, toBaseCurrency, toDisplayCurrency, uid };
