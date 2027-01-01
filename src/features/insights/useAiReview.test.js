import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewPayload } from "./useAiReview.js";
import { localDateString } from "../finance/calculations.js";

test("review payload reports monetary values in the selected display currency", () => {
  const today = localDateString();
  const payload = buildReviewPayload(
    [{ date: today, category: "Food", amount: 10 }],
    [{ name: "Trip", savedAmount: 10, targetAmount: 100, monthlyContribution: 5, deadline: "2027-12-31" }],
    { monthlyBudget: 100 },
    [{ date: today, source: "Salary", amount: 3 }],
    "INR",
    80
  );

  assert.equal(payload.currency, "INR");
  assert.equal(payload.spent, 800);
  assert.equal(payload.budget, 8000);
  assert.equal(payload.categories.Food, 800);
  assert.equal(payload.goals[0].target, 8000);
  assert.equal(payload.income.totalThisMonth, 240);
  assert.equal(payload.recent[0].a, 800);
});
