import { computeRisk, fmt, fmt2, getMonthExpenses, sum } from "../finance/calculations.js";

const WANT_LEVELS = [
  { v: 1, label: "just curious" },
  { v: 2, label: "kind of" },
  { v: 3, label: "want it" },
  { v: 4, label: "really want it" },
  { v: 5, label: "need it" }
];

const ITEM_HINTS = [
  { re: /coffee|latte|boba|bubble ?tea|energy drink|snack|lunch|dinner|takeout|takeaway|doordash|uber ?eats|delivery|pizza/i, kind: "treat" },
  { re: /phone|laptop|macbook|ipad|tablet|console|playstation|xbox|nintendo|switch|tv|monitor|camera|airpods|headphones|earbuds|drone|speaker/i, kind: "big-ticket" },
  { re: /shoes|sneakers|jacket|hoodie|jeans|shirt|dress|coat|bag|purse|watch|clothes/i, kind: "wearable" },
  { re: /game|steam|fortnite|minecraft|roblox|dlc|skin|collectible|figure|lego|vinyl|book/i, kind: "fun" },
  { re: /gift|present|birthday|anniversary|wedding/i, kind: "gift" },
  { re: /concert|festival|ticket|flight|hotel|trip|vacation|course|class/i, kind: "experience" }
];

const KIND_ADVICE = {
  treat: "Small treats are about frequency, not this one purchase — watch the habit, not the cup.",
  "big-ticket": "For big-ticket stuff, check refurbished or last-gen first — often 20–30% less for nearly the same thing. Sale dates are worth waiting for.",
  wearable: "Clothes math: cost-per-wear is the honest price. Worn weekly, even a pricey jacket gets cheap — worn twice ever, it never does.",
  fun: "Fun money is allowed — just make sure it comes out of what's left this month, not out of a goal.",
  gift: "Gifts for people you love almost never qualify as regret — the only question is whether the month can absorb it.",
  experience: "Experiences tend to beat stuff on the regret scale. The only real question is whether the timing works."
};

function analyzePurchase({ amount, category, item, want = 3 }, expenses, goals, settings, now = new Date()) {
  const amt = Number(amount) || 0;
  const risk = computeRisk(expenses, settings, now);
  const remainingBudget = risk.remaining;
  const daysLeft = Math.max(1, risk.totalDays - risk.day + 1);
  const pctOfRemaining = risk.budget > 0 ? (remainingBudget > 0 ? (amt / remainingBudget) * 100 : 999) : null;
  const hourlyWage = Number(settings.hourlyWage) || (Number(settings.monthlyIncome) ? Number(settings.monthlyIncome) / 160 : 0);
  const hoursOfWork = hourlyWage > 0 ? amt / hourlyWage : null;
  const monthExp = getMonthExpenses(expenses, now);
  const catSpent = sum(monthExp.filter((e) => e.category === category), "amount");
  const catBudget = Number(settings.categoryBudgets?.[category]) || 0;

  const goalImpacts = goals.map((g) => {
    const dailyContribution = (Number(g.monthlyContribution) || 0) / 30.44;
    const delayDays = dailyContribution > 0 ? amt / dailyContribution : null;
    return { id: g.id, name: g.name, delayDays };
  });
  const worstGoalDelay = goalImpacts.reduce((m, g) => (g.delayDays && g.delayDays > (m?.delayDays || 0) ? g : m), null);

  /* ---- factor scores: 0 (bad) → 1 (great) ---- */
  const noBudget = risk.budget <= 0;
  const dailyAllowance = noBudget ? null : Math.max(0, remainingBudget) / daysLeft;

  let budgetFit;
  if (noBudget) budgetFit = 0.5;
  else if (remainingBudget <= 0) budgetFit = 0;
  else {
    const r = amt / Math.max(remainingBudget, 1);
    budgetFit = r <= 0.05 ? 1 : r <= 0.15 ? 0.85 : r <= 0.3 ? 0.65 : r <= 0.5 ? 0.4 : r <= 0.75 ? 0.2 : 0.05;
  }

  let pace;
  if (noBudget) pace = 0.5;
  else if (risk.level === "over") pace = 0.05;
  else {
    pace = risk.pct <= 80 ? 0.9 : risk.pct <= 100 ? 0.6 : risk.pct <= 115 ? 0.3 : 0.1;
  }

  let catRoom;
  if (!catBudget) catRoom = 0.6;
  else {
    const r = (catSpent + amt) / catBudget;
    catRoom = r <= 0.7 ? 1 : r <= 0.9 ? 0.75 : r <= 1 ? 0.5 : 0.15;
  }

  let goalCost;
  if (!worstGoalDelay) goalCost = 0.8;
  else {
    const d = worstGoalDelay.delayDays;
    goalCost = d <= 1 ? 1 : d <= 3 ? 0.8 : d <= 7 ? 0.6 : d <= 21 ? 0.35 : 0.15;
  }

  const effort = hoursOfWork === null ? 0.5 : hoursOfWork <= 1 ? 1 : hoursOfWork <= 4 ? 0.85 : hoursOfWork <= 8 ? 0.65 : hoursOfWork <= 16 ? 0.4 : 0.2;
  const desire = [0.15, 0.35, 0.6, 0.85, 1][Math.min(4, Math.max(0, (Number(want) || 3) - 1))];

  const FACTORS = [
    { label: "budget fit", w: 0.3, v: budgetFit },
    { label: "this month's pace", w: 0.15, v: pace },
    { label: `room in ${category}`, w: 0.12, v: catRoom },
    { label: "goal impact", w: 0.13, v: goalCost },
    { label: "hours of work", w: 0.1, v: effort },
    { label: "how much you want it", w: 0.2, v: desire }
  ];
  const score = Math.round(FACTORS.reduce((s, f) => s + f.w * f.v, 0) * 100);

  /* ---- verdict: considered, not a knee-jerk yes ---- */
  let verdict, tone;
  if (noBudget) { verdict = "Hard to say yet"; tone = "unset"; }
  else if (score >= 80) { verdict = "Worth it"; tone = "low"; }
  else if (score >= 65) { verdict = "Looks worth it"; tone = "low"; }
  else if (score >= 50) { verdict = "Sleep on it"; tone = "moderate"; }
  else if (score >= 35) { verdict = "Hold off"; tone = "high"; }
  else { verdict = "Not this month"; tone = "over"; }

  /* ---- suggested wait (rule-of-thumb cooling-off) ---- */
  let waitDays = 0;
  if (!noBudget && score < 80) {
    if (dailyAllowance !== null && amt > dailyAllowance * 3) waitDays = 3;
    else if (dailyAllowance !== null && amt > dailyAllowance) waitDays = 1;
    else if (score < 65) waitDays = 1;
  }

  /* ---- the advice: personal, about THIS item, THIS cost, THIS budget ---- */
  const advice = [];
  const name = (item || "").trim();
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  if (noBudget) {
    advice.push("No monthly budget set — set one in Setup and this answer gets a lot sharper. Right now it's a coin flip with extra steps.");
  } else {
    const after = remainingBudget - amt;
    if (after >= 0) {
      advice.push(`Pay for it and ${fmt(after)} would be left to carry the last ${daysLeft} day${daysLeft === 1 ? "" : "s"} of the month — about ${fmt2(after / daysLeft)} a day.`);
    } else {
      advice.push(`The money isn't there: buying it now puts you ${fmt(-after)} into next month before the month even starts.`);
    }

    if (remainingBudget < amt) {
      // waiting doesn't fix being short — the actionable advice is a save-up plan
      advice.push(`A cleaner path: set aside ${fmt2(amt / 4)} a week and buy it outright in about a month — no budget damage, no card hangover.`);
    } else if (waitDays === 3) advice.push("This costs more than a few days of spending money, so the 72-hour rule applies. Still want it Thursday? Then it's probably real.");
    else if (waitDays === 1) advice.push("Give it a day before pulling the trigger — a surprising number of wants don't survive a night's sleep.");

    if (worstGoalDelay && worstGoalDelay.delayDays > 2) {
      advice.push(`Heads up: this pushes "${worstGoalDelay.name}" back roughly ${Math.round(worstGoalDelay.delayDays)} days. Only you know if that trade is worth it.`);
    }

    if (catBudget > 0 && catSpent + amt > catBudget) {
      advice.push(`${category} is already at ${fmt(catSpent)} of its ${fmt(catBudget)} line — this tips it over. Accept that knowingly, or trim somewhere else.`);
    }

    if (want >= 4) advice.push("You clearly want this one — so the real question is timing, not desire. If the money works, don't guilt yourself out of it.");
    else if (want <= 2) advice.push(`You're lukewarm about it. A ${fmt(amt)} "meh" is exactly the kind of purchase future-you returns — or worse, never does.`);

    const kind = name ? (ITEM_HINTS.find((h) => h.re.test(name))?.kind) : null;
    if (kind && KIND_ADVICE[kind]) advice.push(KIND_ADVICE[kind]);

    if (want >= 4 && budgetFit <= 0.4) {
      advice.push("Wanting it badly doesn't change the math — it just makes the wait feel longer. The budget side of this is still shaky.");
    } else if (want <= 2 && budgetFit >= 0.85 && score >= 65) {
      advice.push("Money-wise it's fine — the hesitation is coming from you, not the wallet. That's worth listening to.");
    }

    advice.splice(6);
  }

  /* ---- one-sentence bottom line ---- */
  let headline;
  if (noBudget) headline = "Set a budget first — then ask me again.";
  else if (remainingBudget < 0) headline = `${name ? cap(name) : "This purchase"} is next-month money — this month is already spent.`;
  else if (verdict === "Worth it") headline = `${name ? cap(name) : "This"} fits. It's ${Math.round(pctOfRemaining)}% of what's left and the month absorbs it.`;
  else if (verdict === "Looks worth it") headline = `${name ? cap(name) : "This"} fits, with room to spare${waitDays ? " — but a short wait wouldn't hurt" : ""}.`;
  else if (verdict === "Sleep on it") headline = waitDays
    ? `The math is tight but not fatal — sleep on it${waitDays === 3 ? " for a few days" : ""}, then decide.`
    : `It fits, but it's a real chunk of what's left — make sure ${name ? `"${name}"` : "it"} beats whatever else that money could do.`;
  else if (verdict === "Hold off") headline = "The money math leans no right now. If it can wait, let it wait.";
  else headline = "The money math says no for now — save up for it, or wait for a fresh month.";

  return { amt, pctOfRemaining, hoursOfWork, catSpent, catBudget, goalImpacts, worstGoalDelay, verdict, tone, advice, remainingBudget, risk, score, factors: FACTORS, waitDays, headline, noBudget, daysLeft };
}


export { analyzePurchase, WANT_LEVELS };
