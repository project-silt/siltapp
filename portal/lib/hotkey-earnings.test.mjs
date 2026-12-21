import test from "node:test";
import assert from "node:assert/strict";
import {perDayFrom, siltValue, earningsOf, earningText, perU16} from "./hotkey-earnings.mjs";
const G = 1_000_000_000n;
test("a payout repeated for a day", () => {
  assert.equal(perDayFrom(10n * G, 360), 800n * G); // 28,800 / 360 = 80 payouts
  assert.equal(perDayFrom(10n * G, 0), 0n);
});
test("SILT value of tokens at a price, rounded down; no price = null", () => {
  assert.equal(siltValue(100n * G, {n: 1n, d: 4n}), 25n * G);
  assert.equal(siltValue(100n * G, null), null);
});
test("role by permit and shares from the vectors", () => {
  const v = earningsOf({netuid: 3, uid: 1, permits: [true, true], incentives: [0, 65535], dividends: [65535, 0], emissions: [5n, 7n * G], tempo: 360, price: null});
  assert.equal(v.role, "validator"); assert.equal(v.incentive, 1); assert.equal(v.dividends, 0); assert.equal(v.perDay, 560n * G);
  const m = earningsOf({netuid: 3, uid: 0, permits: [false], incentives: [], dividends: [], emissions: [], tempo: 360});
  assert.equal(m.role, "miner"); assert.equal(m.perDay, 0n);
  assert.equal(perU16(0), 0);
});
test("the words", () => {
  assert.equal(earningText({role: "miner", perDay: 5n}, "12.5000", "SN8"), "Earning about 12.5000 SN8 a day as a miner.");
  assert.equal(earningText({role: "validator", perDay: 0n}, "0", "SN8"), "Registered as a validator. The last payout gave it nothing.");
});
