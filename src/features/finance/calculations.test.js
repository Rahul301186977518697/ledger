import test from "node:test";
import assert from "node:assert/strict";
import { computeGoalStatus, computeRisk, localDateString } from "./calculations.js";

test("localDateString uses the date's local calendar fields", () => {
  const date = new Date(2025, 0, 2, 0, 15);

  assert.equal(localDateString(date), "2025-01-02");
});

test("computeRisk totals expenses for the selected month and projects the pace", () => {
  const now = new Date(2025, 2, 15, 12);
  const expenses = [
    { date: "2025-03-05", amount: "300" },
    { date: "2025-02-28", amount: 900 }
  ];

  const risk = computeRisk(expenses, { monthlyBudget: "1000" }, now);

  assert.equal(risk.spent, 300);
  assert.equal(risk.projected, 620);
  assert.equal(risk.remaining, 700);
  assert.equal(risk.level, "low");
});

test("computeGoalStatus clamps completed goals to zero remaining", () => {
  const now = new Date(2025, 2, 15, 12);
  const status = computeGoalStatus({
    deadline: "2025-12-31",
    targetAmount: 500,
    savedAmount: 600,
    monthlyContribution: 50
  }, now);

  assert.equal(status.remaining, 0);
  assert.equal(status.onTrack, true);
  assert.equal(status.pct, 100);
});
