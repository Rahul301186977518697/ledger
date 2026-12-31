import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { aiSetConfig } from "../../ai.js";
import { loadKey, saveKey, STORAGE_WARNING_EVENT } from "./storage.js";

const originalWindow = globalThis.window;

afterEach(() => {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
});

test("loadKey keeps valid saved data in the existing format", async () => {
  globalThis.window = { localStorage: { getItem: () => '[{"amount":12}]' } };

  assert.deepEqual(await loadKey("finance:expenses", []), [{ amount: 12 }]);
});

test("loadKey warns and leaves invalid saved data untouched", async () => {
  const warnings = [];
  let savedValue = "{invalid";
  globalThis.window = {
    localStorage: { getItem: () => savedValue },
    dispatchEvent: (event) => warnings.push(event)
  };

  assert.deepEqual(await loadKey("finance:expenses", []), []);
  assert.equal(savedValue, "{invalid");
  assert.equal(warnings[0].type, STORAGE_WARNING_EVENT);
  assert.match(warnings[0].detail, /expenses could not be read/);
});

test("saveKey warns when browser storage rejects a write", async () => {
  const warnings = [];
  globalThis.window = {
    localStorage: { setItem: () => { throw new Error("storage full"); } },
    dispatchEvent: (event) => warnings.push(event)
  };

  await saveKey("finance:expenses", []);

  assert.equal(warnings[0].type, STORAGE_WARNING_EVENT);
  assert.match(warnings[0].detail, /Could not save expenses/);
});

test("saving AI settings warns when browser storage rejects a write", () => {
  const warnings = [];
  globalThis.window = {
    localStorage: {
      getItem: () => null,
      removeItem: () => {},
      setItem: () => { throw new Error("storage full"); }
    },
    dispatchEvent: (event) => warnings.push(event)
  };

  aiSetConfig({ key: "test-key" });

  assert.equal(warnings[0].type, STORAGE_WARNING_EVENT);
  assert.match(warnings[0].detail, /Could not save AI settings/);
});
