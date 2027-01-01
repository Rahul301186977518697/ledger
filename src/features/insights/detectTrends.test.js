import test from "node:test";
import assert from "node:assert/strict";
import { detectTrends } from "./detectTrends.js";
import { localDateString } from "../finance/calculations.js";

test("weekday and weekend trend averages include dates with no expenses", () => {
  const now = new Date(2025, 2, 15, 12);
  const expenses = [
    ...["03", "04", "05", "06", "07", "10", "11", "12", "13", "14"]
      .map((day) => ({ date: `2025-03-${day}`, amount: 10, category: "Food" })),
    { date: "2025-03-08", amount: 14, category: "Food" }
  ];

  const trends = detectTrends(expenses, [], now);

  assert.equal(trends.some((trend) => trend.title === "Weekends cost more"), false);
});

test("small-purchase trend uses the selected currency's threshold and formatting", () => {
  const today = localDateString();
  const expenses = Array.from({ length: 8 }, () => ({ date: today, amount: 0.1, category: "Food" }));

  const trend = detectTrends(expenses, [], new Date(), "INR", 80)
    .find((entry) => entry.title === "Small purchases are adding up");

  assert.match(trend.detail, /under ₹10/);
  assert.match(trend.detail, /₹64/);
});
