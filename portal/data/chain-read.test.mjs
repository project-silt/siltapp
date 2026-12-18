import test from "node:test";
import assert from "node:assert/strict";
import {networkCostAt, blocksToFloor, nextAllowedBlock, NETWORK_BURN_FLOOR as FLOOR} from "./chain-read.mjs";

const G = 1_000_000_000n;
const sch = {paid: 4n * G, lastBlock: 1000, interval: 201_600, floor: FLOOR, spacing: 28_800};

test("registration price: doubles the last price paid, then decays to the floor over the interval", () => {
  assert.equal(networkCostAt(sch, 1000), 8n * G);                        // just registered: twice what was paid
  assert.equal(networkCostAt(sch, 1000 + 100_800), 6n * G);              // half way: 8 − 4 × ½
  assert.equal(networkCostAt(sch, 1000 + 201_600), 4n * G);              // a whole interval later: 8 − 4 = the price paid
  assert.equal(networkCostAt({...sch, paid: FLOOR}, 1000 + 201_600), FLOOR); // from the 1 SILT floor it is back at the floor after one interval
  assert.equal(networkCostAt(sch, 1000 + 900_000), FLOOR);               // never below it
});

test("blocks until the price reaches the floor", () => {
  assert.equal(blocksToFloor(sch, 1000), 352_800);                       // (8 − 1) ÷ 4 intervals = 1.75 × 201,600
  assert.equal(blocksToFloor({...sch, paid: FLOOR}, 1000), 201_600);
  const at = blocksToFloor(sch, 1000 + 50_000);
  assert.ok(networkCostAt(sch, 1000 + 50_000 + at) <= FLOOR);
  assert.ok(networkCostAt(sch, 1000 + 50_000 + at - 1) > FLOOR);
  assert.equal(blocksToFloor(sch, 1000 + 400_000), 0);
});

test("one new subnet per 28,800 blocks", () => {
  assert.equal(nextAllowedBlock(sch), 1000 + 28_800);
  assert.equal(nextAllowedBlock({...sch, lastBlock: 0}), 0);            // nobody has registered yet
  assert.equal(nextAllowedBlock({...sch, spacing: 0}), 0);              // a runtime without the limit
  assert.equal(nextAllowedBlock({...sch, nextAllowed: 77_000}), 77_000); // the chain's own answer wins when it gives one
});

test("a chain with a 0.01 SILT floor (testnet)", () => {
  const f = 10_000_000n, s = {paid: f, lastBlock: 500, interval: 201_600, floor: f, spacing: 28_800};
  assert.equal(networkCostAt(s, 500), 2n * f);
  assert.equal(networkCostAt(s, 500 + 201_600), f);
  assert.equal(blocksToFloor(s, 500), 201_600);
  assert.equal(blocksToFloor({...s, paid: 100n * f}, 500), Math.ceil(199 * 201_600 / 100));  // (2P − floor) ÷ P intervals
});

import {explain} from "../wallet.mjs";
test("an early subnet registration is explained in plain words", () => {
  assert.match(explain({code: "ChainError", message: "SubtensorModule.SubnetRegistrationCooldown"}), /only one new subnet can be registered a day/);
});

import {dailyYield} from "./chain-read.mjs";
test("daily yield: last payout over the stake before it, scaled to a day", () => {
  // paid 10 on 1010 after → before 1000 → 1% a payout; tempo 360 → 80 payouts a day → 0.8
  assert.equal(dailyYield(10n, 1010n, 1010n, 360), 0.8);
  assert.equal(dailyYield(10n, null, 1000n, 360), 0.8);          // no stake-after: the stake now
  assert.equal(dailyYield(10n, 5n, 1000n, 360), 0.8);            // stake-after not larger than the payout: the stake now
  assert.equal(dailyYield(0n, 1000n, 1000n, 360), null);         // nothing paid
  assert.equal(dailyYield(10n, 1010n, 1010n, 0), null);          // no tempo
  assert.equal(dailyYield(10n, null, 0n, 360), null);            // no stake
});
