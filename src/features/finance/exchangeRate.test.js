import test from "node:test";
import assert from "node:assert/strict";
import { fetchUsdToInr, isValidExchangeRate } from "./exchangeRate.js";
import { fmt, fmt2, toBaseCurrency, toDisplayCurrency } from "./calculations.js";

test("formats and converts canonical USD values in INR without changing stored values", () => {
  assert.equal(toDisplayCurrency(10, "INR", 83), 830);
  assert.equal(toBaseCurrency(830, "INR", 83), 10);
  assert.ok(Math.abs(toDisplayCurrency(toBaseCurrency(1, "INR", 93.53), "INR", 93.53) - 1) < 1e-10);
  assert.equal(fmt(123456, "INR", 83), "₹1,02,46,848");
  assert.equal(fmt2(10, "USD"), "$10.00");
  assert.throws(() => toDisplayCurrency(1, "INR", 0), /positive USD\/INR rate/);
});

test("fetchUsdToInr validates service results and records retrieval day", async () => {
  const record = await fetchUsdToInr(async (url) => {
    assert.match(url, /from=USD&to=INR/);
    return { ok: true, json: async () => ({ base: "USD", date: "2026-12-31", rates: { INR: 93.53 } }) };
  }, new Date(2027, 0, 1));

  assert.deepEqual(record, {
    base: "USD", target: "INR", rate: 93.53, date: "2026-12-31", fetchedOn: "2027-01-01"
  });
  assert.equal(isValidExchangeRate(record), true);
});

test("rejects malformed or unsuccessful exchange-rate responses", async () => {
  await assert.rejects(() => fetchUsdToInr(async () => ({
    ok: true, json: async () => ({ base: "USD", date: "2026-12-31", rates: { INR: 0 } })
  })), /invalid USD\/INR data/);
  await assert.rejects(() => fetchUsdToInr(async () => ({ ok: false, status: 503 })), /returned 503/);
});
