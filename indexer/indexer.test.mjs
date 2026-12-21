import test from "node:test";
import assert from "node:assert/strict";
import {openStore} from "./store.mjs";
import {rowsForBlock, describe} from "./activity.mjs";
import {createApi, normalize} from "./server.mjs";
import {shortAddress} from "../portal/lib/units.mjs";

const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY";
const BOB = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty";
const CAROL = "5FLSigC9HGRKVhB9FiEo4Y3koPsNmBmLJbpXg2mp1hXcS59Y";
const G = 1_000_000_000;
const HOUR = 3_600_000, T0 = 1_796_900_000_000;

const trade = (ext, {price, alpha, silt, side = "Buy", maker = ALICE, taker = BOB, makerOffer = 1, takerOffer = 2}) => ({
  extrinsic: ext, pallet: "OrderBook", name: "Trade",
  data: {netuid: 2, price, alpha: String(alpha), silt: String(silt), maker_offer_id: String(makerOffer), maker, taker_offer_id: String(takerOffer), taker, taker_side: side, staked_to: null}});
const fee = (ext, who, amount) => ({extrinsic: ext, pallet: "TransactionPayment", name: "TransactionFeePaid", data: {who, actual_fee: String(amount), tip: "0"}});
const ok = ext => ({extrinsic: ext, pallet: "System", name: "ExtrinsicSuccess", data: {}});
const placeCall = (side, amount, price, onLimit = "Rest") => ({pallet: "OrderBook", method: "place_offer", args: {netuid: 2, side, amount: String(amount), price, stake_to: null, from_hotkey: null, on_limit: onLimit}});

function block(height, time, extrinsics, events) {
  return {height, hash: "0x" + height.toString(16).padStart(64, "0"), time, extrinsics, events};
}

test("a swap, a resting order filled later, a cancel, a failure and a payout", () => {
  const store = openStore();
  // Block 10: Bob swaps (buys) against Alice's resting ask.
  const b10 = block(10, T0, [
    {hash: "0xa", signer: null, call: {pallet: "Timestamp", method: "set", args: {now: String(T0)}}},
    {hash: "0xb", signer: BOB, call: placeCall("Buy", 2 * G, {n: 1, d: 20}, "Cancel")},
  ], [trade(1, {price: {n: 1, d: 20}, alpha: 20 * G, silt: 1 * G}), fee(1, BOB, 800_000), ok(1)]);
  // Block 11 (an hour later): Bob places a resting bid; Alice's limit sell fills part of it and rests.
  const b11 = block(11, T0 + HOUR, [
    {hash: "0xc", signer: BOB, call: placeCall("Buy", 3 * G, {n: 1, d: 25})},
    {hash: "0xd", signer: ALICE, call: {...placeCall("Sell", 100 * G, {n: 1, d: 25}), args: {...placeCall("Sell", 100 * G, {n: 1, d: 25}).args, from_hotkey: ALICE}}},
  ], [
    {extrinsic: 0, pallet: "OrderBook", name: "OfferPlaced", data: {offer_id: "5", owner: BOB}}, fee(0, BOB, 700_000), ok(0),
    {extrinsic: 1, pallet: "OrderBook", name: "OfferPlaced", data: {offer_id: "6", owner: ALICE}},
    trade(1, {price: {n: 1, d: 25}, alpha: 75 * G, silt: 3 * G, side: "Sell", maker: BOB, taker: ALICE, makerOffer: 5, takerOffer: 6}),
    {extrinsic: 1, pallet: "OrderBook", name: "OfferClosed", data: {offer_id: "5", owner: BOB, netuid: 2, side: "Buy", reason: "Filled", refunded: "0"}},
    fee(1, ALICE, 1_700_000), ok(1),
  ]);
  // Block 12: Alice cancels; Bob's next order fails; Alice pays out era 7 to Bob.
  const b12 = block(12, T0 + HOUR + 3000, [
    {hash: "0xe", signer: ALICE, call: {pallet: "OrderBook", method: "cancel_offer", args: {offer_id: "6"}}},
    {hash: "0xf", signer: BOB, call: placeCall("Buy", 1, {n: 1, d: 25})},
    {hash: "0x10", signer: ALICE, call: {pallet: "Staking", method: "payout_stakers", args: {validator_stash: ALICE, era: 7}}},
    {hash: "0x11", signer: CAROL, call: {pallet: "Utility", method: "force_batch", args: {calls: []}}},
  ], [
    {extrinsic: 0, pallet: "OrderBook", name: "OfferClosed", data: {offer_id: "6", owner: ALICE, netuid: 2, side: "Sell", reason: "Cancelled", refunded: String(25 * G)}}, fee(0, ALICE, 500_000), ok(0),
    fee(1, BOB, 600_000), {extrinsic: 1, pallet: "System", name: "ExtrinsicFailed", data: {dispatch_error: {Module: {index: 34, error: "0x02000000"}}}},
    {extrinsic: 2, pallet: "Staking", name: "PayoutStarted", data: {era_index: 7, validator_stash: ALICE, page: 0, next: null}},
    {extrinsic: 2, pallet: "Staking", name: "Rewarded", data: {stash: ALICE, dest: "Staked", amount: String(10 * G)}},
    {extrinsic: 2, pallet: "Staking", name: "Rewarded", data: {stash: BOB, dest: "Staked", amount: String(26 * G)}},
    fee(2, ALICE, 400_000), ok(2),
    {extrinsic: 3, pallet: "Utility", name: "ItemCompleted", data: {}}, {extrinsic: 3, pallet: "Utility", name: "ItemFailed", data: {error: {Token: "FundsUnavailable"}}}, {extrinsic: 3, pallet: "Utility", name: "ItemCompleted", data: {}},
    fee(3, CAROL, 300_000), ok(3),
  ]);
  for (const b of [b10, b11, b12]) store.writeBlock({height: b.height, hash: b.hash, time: b.time, ...rowsForBlock(b, () => "OrderBook.AmountTooLow")});

  const api = createApi(store), get = (p, q = "") => api(p, new URLSearchParams(q));
  assert.deepEqual(get("/v1/status")[1].height, 12);

  const [, markets] = get("/v1/markets");
  assert.equal(markets[2].trades24h, 2);
  assert.equal(markets[2].volume24h, String(4 * G));
  assert.ok(Math.abs(markets[2].change24h - (0.04 / 0.05 - 1)) < 1e-12);
  assert.equal(markets[2].high24h, 0.05); assert.equal(markets[2].low24h, 0.04);

  const [, trades] = get("/v1/trades/2", "limit=5");
  assert.equal(trades.length, 2);
  assert.deepEqual(trades[0].price, {n: 1, d: 25});
  assert.equal(trades[0].side, "Sell");

  const [, candles] = get("/v1/candles/2", "interval=3600");
  assert.equal(candles.length, 2);
  assert.equal(candles[0].time % 3600, 0);
  assert.deepEqual([candles[0].open, candles[0].close, candles[1].open, candles[1].close], [0.05, 0.05, 0.04, 0.04]);
  assert.equal(candles[1].volume, 3);

  const [, bob] = get("/v1/activity/" + BOB);
  assert.deepEqual(bob.map(r => r.block), [12, 12, 11, 11, 10]); // newest first
  const kinds = Object.fromEntries(bob.map(r => [r.hash + ":" + r.kind, r]));
  assert.equal(kinds["0xb:Swap"].summary, "Bought 20 SN2 for 1 SILT");
  assert.equal(kinds["0xb:Swap"].fee, "800000");
  assert.equal(kinds["0xc:Limit buy"].summary, "Buy SN2 at 0.040000 with 3 SILT · resting");
  assert.equal(kinds["0xd:Buy order filled"].summary, "Bought 75 SN2 for 3 SILT at 0.040000 · order #5");
  assert.ok(kinds["0xf:Limit buy"].failed);
  assert.equal(kinds["0xf:Limit buy"].partial, null);
  const [, carol] = get("/v1/activity/" + CAROL);
  assert.equal(carol.length, 1);
  assert.equal(carol[0].failed, false);
  assert.deepEqual(carol[0].partial, {failed: 1, total: 3}); // one of three steps failed, the transaction itself succeeded
  assert.equal(kinds["0xf:Limit buy"].summary, "Limit buy failed: OrderBook.AmountTooLow");
  assert.equal(kinds["0x10:Staking reward"].summary, "Round 7: +26 SILT");

  const [, alice] = get("/v1/activity/" + ALICE);
  const a = Object.fromEntries(alice.map(r => [r.hash + ":" + r.kind, r]));
  assert.equal(a["0xd:Limit sell"].summary, "Sold 75 SN2 for 3 SILT; the rest rests at 0.040000");
  assert.equal(a["0xe:Cancel order"].summary, "Order #6 · refunded 25 SN2");
  assert.equal(a["0x10:Claim reward"].summary, "Round 7 for 5Grwv…KutQY");

  const [, rewards] = get("/v1/rewards/" + BOB);
  assert.deepEqual(rewards.map(r => [r.era, r.reward, r.claimed]), [[7, String(26 * G), true]]);
  store.close();
});

test("API refuses bad input", () => {
  const api = createApi(openStore()), get = (p, q = "") => api(p, new URLSearchParams(q));
  assert.equal(get("/v1/trades/abc")[0], 400);
  assert.equal(get("/v1/trades/2", "limit=9999")[0], 400);
  assert.equal(get("/v1/candles/2", "interval=7")[0], 400);
  assert.equal(get("/v1/activity/not-an-address")[0], 400);
  assert.equal(get("/v2/markets")[0], 404);
  assert.equal(get("/v1/markets")[0], 200);
  assert.equal(normalize(ALICE), ALICE);
});

test("plain words for calls without events", () => {
  assert.equal(describe({pallet: "Staking", method: "nominate", args: {targets: [{Id: ALICE}, BOB]}}, []).summary, "Nominated 5Grwv…KutQY, 5FHne…694ty");
  assert.equal(describe({pallet: "Balances", method: "transfer_keep_alive", args: {dest: {Id: BOB}, value: "2000000000"}}, []).summary, "Sent 2 SILT to 5FHne…694ty");
  assert.equal(describe({pallet: "Proxy", method: "proxy", args: {}}, []).kind, "Proxy.proxy");
});

// Optional: SILT_DEV_HTTP=http://127.0.0.1:9944 decodes the latest finalized blocks of a dev node.
test("live: decode recent finalized blocks", {skip: !process.env.SILT_DEV_HTTP}, async () => {
  const {httpRpc, readBlock} = await import("./follow.mjs");
  const {readRegistry} = await import("../portal/lib/meta.mjs");
  const rpc = httpRpc(process.env.SILT_DEV_HTTP);
  const fin = parseInt((await rpc("chain_getHeader", [await rpc("chain_getFinalizedHead")])).number, 16);
  const regs = new Map();
  const at = async h => { const v = (await rpc("state_getRuntimeVersion", [h])).specVersion; if (!regs.has(v)) regs.set(v, readRegistry(await rpc("state_getMetadata", [h]))); return regs.get(v); };
  for (let h = Math.max(1, fin - 20); h <= fin; h++) {
    const b = await readBlock(rpc, h, at);
    assert.ok(b.time > 0);
    rowsForBlock(b);
  }
});

// A runtime upgrade's block: System.set_code with ~2.5 MB of code (rc7's was 2,489,857 bytes).
// A tiny hand-made registry stands in for the chain's metadata.
test("a 2.5 MB set_code block decodes, and an undecodable extrinsic is skipped, not fatal", async () => {
  const {readBlock} = await import("./follow.mjs");
  const {decodeExtrinsic} = await import("../portal/lib/meta.mjs");
  const {hex} = await import("../portal/lib/scale.mjs");
  const reg = {
    types: {
      0: {path: [], def: {kind: "primitive", prim: "u8"}},
      1: {path: [], def: {kind: "sequence", type: 0}},
      2: {path: ["frame_system", "pallet", "Call"], def: {kind: "variant", variants: [{name: "set_code", index: 2, fields: [{name: "code", type: 1}]}]}},
      3: {path: ["RuntimeCall"], def: {kind: "variant", variants: [{name: "System", index: 0, fields: [{type: 2}]}]}},
    },
    call: 3, extrinsic: {},
  };
  const compact = n => n < 1 << 30 ? Uint8Array.of(...[0, 8, 16, 24].map(s => ((n << 2 | 2) >>> s) & 255)) : null;
  const wrap = body => { const out = new Uint8Array(4 + body.length); out.set(compact(body.length)); out.set(body, 4); return out; };
  const CODE = 2_489_857;
  const body = new Uint8Array(1 + 2 + 4 + CODE); body.set([4, 0, 2]); body.set(compact(CODE), 3); body.fill(0xab, 7);
  const setCode = hex(wrap(body));
  const junk = hex(wrap(Uint8Array.of(4, 0x7f, 0)));

  const d = decodeExtrinsic(reg, setCode);
  assert.equal(d.call.method, "set_code");
  assert.equal((d.call.args.code.length - 2) / 2, CODE);

  const rpc = async (method) => ({
    chain_getBlockHash: "0x" + "11".repeat(32),
    chain_getBlock: {block: {header: {parentHash: "0x" + "22".repeat(32)}, extrinsics: [junk, setCode]}},
    state_getStorage: null,
  })[method];
  const b = await readBlock(rpc, 2838, async () => reg);
  assert.equal(b.extrinsics.length, 2);
  assert.equal(b.extrinsics[0].call, null);
  assert.equal(b.extrinsics[1].call.method, "set_code");
  assert.deepEqual(b.skipped.map(x => x.index), [0]);
  assert.match(b.skipped[0].error, /Unknown pallet/);
  rowsForBlock(b);
});

// Seen on the testnet: ~59k bot trades made /v1/markets take minutes (a per-row subquery), which
// blocked every endpoint and the block follower. Every endpoint must stay fast on a big history.
test("every endpoint answers in under 200 ms with 60k trades", () => {
  const store = openStore();
  const blocks = 86_400, start = T0 - blocks * 3000; // three days of 3 s blocks
  let n = 0;
  for (let h = 1; h <= blocks; h++) {
    const trades = [], activity = [], rewards = [];
    if (h % 10 < 7) { // 0.7 trades a block; netuid 12 gets about a third
      const netuid = h % 3 === 0 ? 12 : 1 + (h % 13);
      trades.push({idx: 1, netuid, price: {n: 1_000_000 + (h % 5000), d: 1_000_000}, alpha: 1000, silt: 1000, side: h % 2 ? "Buy" : "Sell", maker: ALICE, taker: BOB, makerOffer: String(h), takerOffer: String(h + 1)});
      activity.push({account: BOB, idx: 1, seq: 0, hash: "0x" + h.toString(16), kind: "Swap", summary: "Bought", fee: 1, failed: false});
      n++;
    }
    if (h % 40 === 0) rewards.push({account: BOB, idx: 2, era: Math.floor(h / 1200), validator: ALICE, amount: 5});
    store.writeBlock({height: h, hash: "0x" + h.toString(16), time: start + h * 3000, trades, activity, rewards});
  }
  assert.ok(n >= 60_000, `${n} trades`);
  const api = createApi(store, {cacheMs: 0}), get = (p, q = "") => api(p, new URLSearchParams(q));
  const paths = [["/v1/status"], ["/v1/markets"], ["/v1/trades/12", "limit=500"], ["/v1/trades/5"],
    ...[60, 300, 900, 3600, 14_400, 86_400].map(i => ["/v1/candles/12", "interval=" + i]),
    ["/v1/activity/" + BOB], ["/v1/rewards/" + BOB]];
  for (const [p, q] of paths) {
    const t = performance.now(), [status] = get(p, q), ms = performance.now() - t;
    assert.equal(status, 200, p);
    if (process.env.SHOW_MS) console.log(p, q ?? "", ms.toFixed(1) + " ms");
    assert.ok(ms < 200, `${p}?${q ?? ""} took ${ms.toFixed(0)} ms`);
  }
  const markets = get("/v1/markets")[1];
  assert.equal(Object.keys(markets).length, 13);
  assert.equal(markets[12].last, (1_000_000 + (blocks % 5000)) / 1_000_000); // the newest trade, block 86,400
  assert.equal(get("/v1/trades/12", "limit=1")[1][0].block, blocks);
  assert.equal(get("/v1/activity/" + BOB)[1][0].block, blocks);
  const t0 = performance.now(), [txStatus, tx] = get("/v1/tx/0x" + "0".repeat(62) + "11");
  assert.equal(txStatus, 200); assert.equal(tx, null); assert.ok(performance.now() - t0 < 200);
  assert.equal(get("/v1/tx/nothex")[0], 400);
  store.writeBlock({height: blocks + 1, hash: "0xff", time: T0, trades: [], activity: [{account: ALICE, idx: 3, seq: 0, hash: "0x" + "ab".repeat(32), kind: "Stake", summary: "Bonded 1 SILT", fee: 1, failed: false}], rewards: []});
  assert.deepEqual(get("/v1/tx/0x" + "ab".repeat(32))[1], {hash: "0x" + "ab".repeat(32), block: blocks + 1, idx: 3, signer: ALICE});
});

test("a database from before last_trade gets it filled on open", async () => {
  const {mkdtempSync, rmSync} = await import("node:fs"), {join} = await import("node:path"), {tmpdir} = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "siltidx-")), file = join(dir, "i.sqlite");
  let store = openStore(file);
  store.writeBlock({height: 10, hash: "0xa", time: T0, trades: [{idx: 0, netuid: 2, price: {n: 3, d: 2}, alpha: 1, silt: 1, side: "Buy", maker: ALICE, taker: BOB}], activity: [], rewards: []});
  store.writeBlock({height: 11, hash: "0xb", time: T0 + 3000, trades: [{idx: 0, netuid: 2, price: {n: 2, d: 1}, alpha: 1, silt: 1, side: "Buy", maker: ALICE, taker: BOB}], activity: [], rewards: []});
  store.db.exec("DROP TABLE last_trade"); store.close();
  const logged = [];
  store = openStore(file, {log: m => logged.push(m)});
  assert.equal(store.markets(T0 + 3000)[2].last, 2);
  assert.match(logged[0], /filled last_trade once: 1 markets/);
  store.close(); store = openStore(file, {log: m => logged.push(m)});
  assert.equal(logged.length, 1); // only the first time
  store.close(); rmSync(dir, {recursive: true});
});

test("daily totals, snapshots and subnet change log", () => {
  const store = openStore(":memory:"), api = createApi(store);
  const DAY = 86_400_000, t0 = 40 * DAY + 1000, tx = (account, n) => ({account, idx: n, seq: 0, hash: "0x" + String(n).padStart(64, "0"), kind: "Transfer", summary: "x", fee: 1, failed: false});
  const split = {netuid: 2, idx: 0, kind: "split", data: {burn: 0, recycle: 0, owner: 18, validators: 41, miners: 41}};
  store.writeBlock({height: 1, hash: "0x1", time: t0, trades: [], activity: [tx("A", 1), tx("B", 2), tx("A", 3)], rewards: [], changes: [split]});
  store.writeBlock({height: 2, hash: "0x2", time: t0 + 3000, trades: [], activity: [tx("A", 1), tx("C", 2)], rewards: []});
  store.writeBlock({height: 3, hash: "0x3", time: t0 + DAY, trades: [], activity: [tx("A", 1)], rewards: [], changes: [{netuid: 2, idx: 1, kind: "enabled", data: {enabled: false}}]});
  const n = store.network(t0 + DAY, 5);
  assert.deepEqual(n.days, [{day: 40, txs: 5, active: 3}, {day: 41, txs: 1, active: 1}]);
  assert.ok(store.snapshotDue(t0)); store.addSnapshot(t0, 1, 5_000_000_000n, 2_000_000_000n);
  assert.ok(!store.snapshotDue(t0 + 60_000)); assert.ok(store.snapshotDue(t0 + 3_600_000));
  assert.deepEqual(store.network(t0, 5).snapshots, [{time: t0, block: 1, issuance: "5000000000", staked: "2000000000"}]);
  const [status, body] = api("/v1/subnet/2/changes", new URLSearchParams());
  assert.equal(status, 200); assert.equal(body.changes.length, 2);
  assert.equal(body.changes[0].enabled, false); assert.equal(body.changes[1].split.owner, 18);
  assert.equal(api("/v1/network", new URLSearchParams())[0], 200);
});

test("emission events become changes", () => {
  const ev = (pallet, name, data) => ({pallet, name, data, extrinsic: null});
  const r = rowsForBlock({height: 1, hash: "0x1", time: 1, extrinsics: [], events: [
    ev("SubtensorModule", "SubnetEmissionWeightsSet", {netuid: 2, weights: [0n, 0n, 1n, 2n, 2n]}), ev("AdminUtils", "SubnetEmissionEnabledSet", {netuid: 2, enabled: true})]});
  assert.deepEqual(r.changes.map(c => c.kind), ["split", "enabled"]);
  assert.deepEqual(r.changes[0].data, {burn: 0, recycle: 0, owner: 20, validators: 40, miners: 40});
});

test("the recipient of a transfer gets a Received row, including inside a batch, and for alpha", () => {
  const ev = (extrinsic, pallet, name, data) => ({extrinsic, pallet, name, data});
  const b = {height: 20, hash: "0x20", time: T0, extrinsics: [
    {hash: "0x1a", signer: ALICE, call: {pallet: "Balances", method: "transfer_keep_alive", args: {dest: BOB, value: String(5 * G)}}},
    {hash: "0x1b", signer: ALICE, call: {pallet: "Utility", method: "batch", args: {calls: []}}},
    {hash: "0x1c", signer: ALICE, call: {pallet: "SubtensorModule", method: "transfer_stake", args: {}}},
    {hash: "0x1d", signer: ALICE, call: placeCall("Buy", 2 * G, {n: 1, d: 20}, "Cancel")},
  ], events: [
    ev(0, "Balances", "Transfer", {from: ALICE, to: BOB, amount: String(5 * G)}),
    ev(1, "Balances", "Transfer", {from: ALICE, to: BOB, amount: String(1 * G)}), ev(1, "Balances", "Transfer", {from: ALICE, to: "5CAROL", amount: String(2 * G)}), ev(1, "Balances", "Transfer", {from: ALICE, to: ALICE, amount: String(1)}),
    ev(2, "SubtensorModule", "AlphaTransferred", {from: ALICE, to: BOB, netuid: 2, amount: String(30 * G)}),
    ev(3, "OrderBook", "Trade", {netuid: 2, price: {n: 1, d: 20}, alpha: String(20 * G), silt: String(1 * G), taker_side: "Buy", maker: BOB, taker: ALICE}), ev(3, "Balances", "Transfer", {from: "5ESCROW", to: BOB, amount: String(1 * G)}),
  ]};
  const got = rowsForBlock(b, () => "x").activity.filter(a => a.kind === "Received").map(a => [a.account, a.summary]);
  assert.deepEqual(got, [[BOB, `Received 5 SILT from ${shortAddress(ALICE)}`], [BOB, `Received 1 SILT from ${shortAddress(ALICE)}`], ["5CAROL", `Received 2 SILT from ${shortAddress(ALICE)}`], [BOB, `Received 30 SN2 from ${shortAddress(ALICE)}`]]);
  const store = openStore(); store.writeBlock({height: 20, hash: "0x20", time: T0, trades: [], rewards: [], ...rowsForBlock(b, () => "x")});
  assert.equal(store.activity(BOB, 50).filter(r => r.kind === "Received").length, 3);
  // The other side in full (for apps that show it in their own address form): from/to on Received rows, and on the sender's row for a single plain transfer.
  const bobRx = store.activity(BOB, 50).filter(r => r.kind === "Received");
  assert.ok(bobRx.every(r => r.from === ALICE && r.to === BOB));
  const sent = store.activity(ALICE, 50).find(r => r.hash === "0x1a");
  assert.deepEqual([sent.from, sent.to], [ALICE, BOB]);
  const multi = store.activity(ALICE, 50).find(r => r.hash === "0x1b"); // paid two accounts: no single counterparty
  assert.deepEqual([multi.from, multi.to], [null, null]);
});

// Direction for the portal's Activity page: signed amounts from the events, never parsed from the summary text.
test("activity rows carry a signed change per asset", () => {
  const ev = (extrinsic, pallet, name, data) => ({extrinsic, pallet, name, data});
  const rows = rowsForBlock({height: 21, hash: "0x21", time: T0, extrinsics: [
    {hash: "0x2a", signer: ALICE, call: {pallet: "Balances", method: "transfer_keep_alive", args: {dest: BOB, value: String(5 * G)}}},
    {hash: "0x2b", signer: ALICE, call: placeCall("Buy", 2 * G, {n: 1, d: 20}, "Cancel")},
    {hash: "0x2c", signer: ALICE, call: {pallet: "Staking", method: "bond", args: {value: String(7 * G)}}},
  ], events: [
    ev(0, "Balances", "Transfer", {from: ALICE, to: BOB, amount: String(5 * G)}),
    ev(1, "OrderBook", "Trade", {netuid: 2, price: {n: 1, d: 20}, alpha: String(20 * G), silt: String(1 * G), taker_side: "Buy", maker: BOB, taker: ALICE}),
    ev(2, "Staking", "Bonded", {stash: ALICE, amount: String(7 * G)}),
  ]}, () => "x").activity;
  const of = (acct, hash, kind) => rows.find(r => r.account === acct && r.hash === hash && (!kind || r.kind === kind)).change;
  assert.deepEqual(of(ALICE, "0x2a"), [{asset: "SILT", amount: String(-5 * G)}]);
  assert.deepEqual(of(BOB, "0x2a", "Received"), [{asset: "SILT", amount: String(5 * G)}]);
  assert.deepEqual(of(ALICE, "0x2b"), [{asset: "SILT", amount: String(-1 * G)}, {asset: "SN2", amount: String(20 * G)}]);
  assert.deepEqual(of(BOB, "0x2b", "Sell order filled"), [{asset: "SILT", amount: String(1 * G)}, {asset: "SN2", amount: String(-20 * G)}]);
  assert.deepEqual(of(ALICE, "0x2c"), [{asset: "SILT", amount: String(-7 * G)}]);
  const store = openStore(); store.writeBlock({height: 21, hash: "0x21", time: T0, trades: [], rewards: [], activity: rows});
  assert.deepEqual(store.activity(ALICE, 10).find(r => r.hash === "0x2c").change, [{asset: "SILT", amount: String(-7 * G)}]);
});

test("the follower backs off on repeated failures and starts over after a success", async () => {
  const {follow} = await import("./follow.mjs");
  const store = openStore(), logs = [], ctl = new AbortController();
  let fails = 6; // two calls per attempt
  const rpc = async (m, p) => {
    if (m === "chain_getBlockHash") return p[0] === 0 ? "0x00" : "0x" + p[0].toString(16).padStart(2, "0");
    if (m === "chain_getFinalizedHead") return "0xfin";
    if (m === "chain_getHeader") return {number: "0x1"};
    if (fails-- > 0) throw new Error("The operation was aborted due to timeout");
    ctl.abort(); throw new Error("stop");
  };
  await follow({rpc, store, signal: ctl.signal, log: m => logs.push(m), prefetch: 1, idleMs: 1, backoffMs: [3, 6, 9]});
  const waits = logs.filter(l => l.startsWith("retrying")).map(l => l.split(" in ")[1]);
  assert.deepEqual(waits.slice(0, 3), ["0.003 s", "0.006 s", "0.009 s"]);
});

test("a node that keeps only recent state: start `behind` blocks under the finalized head, say where, and never skip a block whose state is gone", async () => {
  const {follow} = await import("./follow.mjs");
  const store = openStore(), logs = [], ctl = new AbortController();
  const asked = [];
  const rpc = async (m, p) => {
    if (m === "chain_getBlockHash") return p[0] === 0 ? "0x00" : "0x" + p[0].toString(16).padStart(2, "0");
    if (m === "chain_getFinalizedHead") return "0xfin";
    if (m === "chain_getHeader") return {number: "0x1f40"}; // 8000
    asked.push([m, p]);
    ctl.abort(); throw new Error("State already discarded for block 5000"); // the first block it tries
  };
  await follow({rpc, store, behind: 3000, signal: ctl.signal, log: m => logs.push(m), prefetch: 1, idleMs: 1, backoffMs: [1]});
  assert.equal(store.meta("from"), "5000");
  assert.ok(logs.some(l => /starting at block 5000 \(finalized 8000 minus 3000\)/.test(l)), logs.join("|"));
  assert.match(store.meta("error"), /^block 5000: State already discarded/); // stalled on it, said why
  assert.equal(store.meta("height") ?? null, null); // nothing written, no block skipped
  // a second start keeps the same `from`
  const ctl2 = new AbortController(); const rpc2 = async (m, p) => { if (m === "chain_getFinalizedHead") return "0xfin"; if (m === "chain_getHeader") return {number: "0x2710"}; if (m === "chain_getBlockHash") return "0x00"; ctl2.abort(); throw new Error("stop"); };
  await follow({rpc: rpc2, store, behind: 3000, signal: ctl2.signal, log: () => {}, prefetch: 1, idleMs: 1, backoffMs: [1]});
  assert.equal(store.meta("from"), "5000");
});

test("/v1/status shows from, error and how many extrinsics were skipped as undecodable", async () => {
  const store = openStore(); store.setMeta("height", 5); store.setMeta("from", 5000); store.setMeta("skipped", 2); store.setMeta("error", "block 9: x");
  const s = createApi(store)("/v1/status", new URLSearchParams())[1];
  assert.equal(s.from, 5000); assert.equal(s.skipped, 2); assert.equal(s.error, "block 9: x");
  const fresh = createApi(openStore())("/v1/status", new URLSearchParams())[1];
  assert.deepEqual([fresh.from, fresh.skipped, fresh.error], [1, 0, null]);
});
