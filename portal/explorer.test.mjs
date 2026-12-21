import test from "node:test";
import assert from "node:assert/strict";
import {classify, resolve} from "./search.mjs";
import {describe} from "./lib/describe.mjs";
import {explainBlock} from "./lib/block.mjs";

const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY";
const H = "0x" + "ab".repeat(32);
const markets = [{netuid: 2, ticker: "ORCA", name: "ORCA test subnet"}, {netuid: 12, ticker: "QUIL", name: "Quill"}];

test("search: what the input is", () => {
  assert.deepEqual(classify("17,422"), {kind: "block", value: 17422});
  assert.deepEqual(classify("#5"), {kind: "block", value: 5});
  assert.deepEqual(classify(H.toUpperCase().replace("0X", "0x")), {kind: "hash", value: H});
  assert.deepEqual(classify(" " + ALICE + " "), {kind: "account", value: ALICE});
  assert.deepEqual(classify("SN12"), {kind: "subnet", value: 12});
  assert.deepEqual(classify("subnet 2"), {kind: "subnet", value: 2});
  assert.deepEqual(classify("orca", {markets}), {kind: "subnet", value: 2});
  assert.deepEqual(classify("quill", {markets}), {kind: "subnet", value: 12});
  assert.deepEqual(classify("kraken", {validators: [{name: "Kraken", address: ALICE}]}), {kind: "validator", value: ALICE});
  assert.match(classify("5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQZ").reason, /has a typo/); // bad checksum
  // Either form of a Silt address; other networks are refused with a reason (ADDRESS-WORDING.md).
  assert.deepEqual(classify("silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M"), {kind: "account", value: "5CSfBmNByJVA3GVuH5CEGkba71yvYAUewfpJeNqbSTmTjX2q"});
  assert.match(classify("silt_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB5Pe67H0woWt").reason, /address on another network/);
  assert.match(classify("tao_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB2_GKIFP7N0l").reason, /Bittensor address/);
  assert.match(classify("15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5").reason, /address on another network/);
  assert.match(classify("0x52908400098527886E0F7030069857D2E4169EE7").reason, /address on another network/);
  assert.equal(classify("").kind, "none");
});

test("search: a hash is a transaction if the indexer knows it, else a block", async () => {
  const ctx = h => ({markets, source: {tx: async x => x === h ? {block: 9} : null, block: async x => x === H ? {height: 7} : null}});
  assert.deepEqual(await resolve(H, ctx(H)), {to: "#tx/" + H});
  assert.deepEqual(await resolve(H, ctx(null)), {to: "#block/7"});
  assert.equal((await resolve("nothing like it", ctx(null))).to, null);
});

test("plain words: batches, root calls, block time, transfers", () => {
  const upd = {OrderBook: {update_offer: {offer_id: "1", new_amount: "2000000000", new_price: {n: 1, d: 2}}}};
  const place = {OrderBook: {place_offer: {netuid: 3, side: "Sell", amount: "1", price: {n: 1, d: 1}, on_limit: "Rest"}}};
  assert.deepEqual(describe({pallet: "Utility", method: "force_batch", args: {calls: [upd, upd, place]}}, []), {kind: "Batch", summary: "3 calls: Edit order ×2, Limit sell"});
  assert.match(describe({pallet: "OrderBook", method: "update_offer", args: upd.OrderBook.update_offer}, []).summary, /^Order #1 → 2 at 0\.5/);
  assert.deepEqual(describe({pallet: "Sudo", method: "sudo", args: {call: {System: {set_code: {code: "0x00"}}}}}, []), {kind: "Root call", summary: "Runtime upgrade"});
  assert.equal(describe({pallet: "Timestamp", method: "set", args: {now: "1797009639001"}}, []).summary, "2026-12-11 17:20:39 UTC");
});

test("explainBlock: results, fees and events per transaction", () => {
  const b = {height: 10, hash: H, parentHash: H, time: 1, extrinsics: [
    {hash: "0x01", signer: null, call: {pallet: "Timestamp", method: "set", args: {now: "1"}}},
    {hash: "0x02", signer: ALICE, call: {pallet: "Staking", method: "bond", args: {value: "5000000000"}}},
    {hash: "0x03", signer: ALICE, call: null}],
    events: [{extrinsic: 0, pallet: "System", name: "ExtrinsicSuccess", data: {}},
      {extrinsic: 1, pallet: "TransactionPayment", name: "TransactionFeePaid", data: {who: ALICE, actual_fee: "430559", tip: "0"}},
      {extrinsic: 1, pallet: "System", name: "ExtrinsicFailed", data: {dispatch_error: "BadOrigin"}},
      {extrinsic: null, pallet: "Staking", name: "EraPaid", data: {}}]};
  const x = explainBlock(b, e => typeof e === "string" ? e : "?");
  assert.equal(x.signed, 2);
  assert.deepEqual([x.extrinsics[1].kind, x.extrinsics[1].ok, x.extrinsics[1].error, x.extrinsics[1].fee, x.extrinsics[1].id], ["Stake", false, "BadOrigin", 430559n, "10-1"]);
  assert.equal(x.extrinsics[2].kind, "Unreadable");
  assert.equal(x.events.filter(e => e.extrinsic === null).length, 1);
});

// A chain that continues the first one (mainnet: block 0 is at network height 400,000): heights 0 to 400,000 and hashes it doesn't know go to the first chain's explorer.
test("search with a height offset: v1 heights and unknown hashes go to the first chain; the genesis is never #400,000", async () => {
  const V1 = "../v1/#explorer", H = "0x" + "ab".repeat(32), G = "0x" + "cd".repeat(32);
  const source = {heightOffset: 400_000, tx: async () => null, block: async id => id === G ? {height: 0} : id === H ? {height: 7} : null};
  const ctx = {source, markets: [], v1Url: V1};
  for (const n of [0, 1, 399_999, 400_000]) assert.deepEqual(await resolve(String(n), ctx), {to: null, external: V1 + "/" + n});
  assert.deepEqual(await resolve("400001", ctx), {to: "#block/400001"});                   // this chain's first produced block
  assert.deepEqual(await resolve(G, ctx), {to: "#block/genesis"});                          // its genesis: never a second #400,000
  assert.deepEqual(await resolve(H, ctx), {to: "#block/400007"});                           // raw block 7
  const v1hash = "0x" + "11".repeat(32);
  assert.deepEqual(await resolve(v1hash, ctx), {to: null, external: V1 + "/" + v1hash});    // not on this chain: the first chain's explorer
  // no offset (the testnet) or no v1Url (the old portal): unchanged
  assert.deepEqual(await resolve("12", {source: {heightOffset: 0}, markets: [], v1Url: V1}), {to: "#block/12"});
  assert.deepEqual(await resolve("12", {source, markets: []}), {to: "#block/12"});
});
