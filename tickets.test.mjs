import assert from "node:assert/strict";
import test from "node:test";
import {tradeTicket} from "./wallet-bridge.mjs";
import {accountId} from "./vendor/address.mjs";
const genesis = "0x" + "ab".repeat(32);
test("portable drafts contain only the exact unsigned market terms", () => {
  for (const operation of ["buy","sell","bid","ask"]) {
    const t = tradeTicket({genesis,ticker:"VEC",quantity:"1.250",limit:"0.10",operation, extrinsic:"no", seed:"no"});
    assert.deepEqual(t, {format:"silt-trade-ticket",version:1,genesis,ticker:"VEC",operation,quantity:"1.25",limit:"0.1"});
  }
  for (const change of [{quantity:"-1"},{limit:"0"},{ticker:"SILT"},{genesis:"no"},{operation:"transfer"}])
    assert.throws(() => tradeTicket({genesis,ticker:"VEC",quantity:"1",limit:"1",operation:"bid",...change}));
});
test("public address lookup verifies checksum and prefix", () => {
  const a = "5DVnymdWAz6kCRxKZj7VvrQQLGMgy9xivQ9LTYad2xbeQCy3";
  assert.equal(accountId(a),"3f5e9cbb4fca438316e0a1bede46c13c330aec2ccfd82e15f2de3d94cab0cd71");
  assert.throws(() => accountId(a.slice(0,-1)+"4"),/checksum/);
});
