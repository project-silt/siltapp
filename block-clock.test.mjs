import assert from "node:assert/strict";
import test from "node:test";
import {miningTimestamp} from "./block-clock.mjs";

test("mining timestamp comes from the SILT header digest", () => {
  const digest = "0x0653494c5430b00400000000000001000000";
  assert.equal(miningTimestamp([digest]), 1200);
  assert.throws(() => miningTimestamp([]), /no unique SILT time digest/);
  assert.throws(() => miningTimestamp([digest, digest]), /no unique SILT time digest/);
});
