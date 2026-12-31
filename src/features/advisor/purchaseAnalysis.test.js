import test from "node:test";
import assert from "node:assert/strict";
import { analyzePurchase } from "./purchaseAnalysis.js";

const now = new Date(2025, 2, 15, 12);
const settings = { monthlyBudget: 1000, categoryBudgets: {} };

test("purchase advice reflects the available budget and want level", () => {
  const result = analyzePurchase(
    { amount: 10, category: "Shopping", item: "book", want: 3 },
    [],
    [],
    settings,
    now
  );

  assert.equal(result.remainingBudget, 1000);
  assert.equal(result.verdict, "Looks worth it");
  assert.equal(result.noBudget, false);
  assert.equal(result.factors.length, 6);
});

test("purchase advice uses the exact positive remainder below one dollar", () => {
  const result = analyzePurchase(
    { amount: 0.25, category: "Shopping", item: "book", want: 3 },
    [{ date: "2025-03-10", amount: 999.5 }],
    [],
    settings,
    now
  );

  assert.equal(result.remainingBudget, 0.5);
  assert.equal(result.pctOfRemaining, 50);
});

test("purchase advice does not treat a negative remainder as a positive-dollar denominator", () => {
  const result = analyzePurchase(
    { amount: 25, category: "Shopping", item: "book", want: 3 },
    [{ date: "2025-03-10", amount: 1100 }],
    [],
    settings,
    now
  );

  assert.equal(result.remainingBudget, -100);
  assert.equal(result.pctOfRemaining, 999);
});
