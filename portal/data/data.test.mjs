import assert from "node:assert/strict";
import test from "node:test";
import {decodeBook, decodeOptionPrice, decodeAccountInfo, decodeLedger, decodeExposure, decodeRewardPoints, decodeActiveEra, decodeValidatorPrefs, decodePayee, decodeOffers, reservedForOrders, createV2} from "./v2.mjs";
import {createMock} from "./mock.mjs";
import {storageKey, twox64Concat, blake2_128Concat, enc, hex} from "../lib/scale.mjs";
import {isOrdered, quoteBuy} from "../lib/book.mjs";

const G = 10n ** 9n;
const STASH = "0xac859f8a216eeb1b320b4c76d118da3d7407fa523484d0a980126d3b4d0d220a";

// Bytes read from the "Silt NPoS Single" dev chain (spec 500), Dec 10.
test("v2 decoders read the dev chain's encodings", () => {
  assert.deepEqual(decodeBook("0x0000"), {bids: [], asks: []});
  assert.equal(decodeOptionPrice("0x00"), null);
  assert.deepEqual(decodeOptionPrice("0x0140420f0064000000"), {n: 1_000_000, d: 100});
  const info = decodeAccountInfo("0x000000000200000001000000000000000010a5d4e80000000010a5d4e8000000000000000000000000000000000000000000000000000080");
  assert.equal(info.free, 1000n * G);
  assert.equal(info.reserved, 1000n * G);
  const ledger = decodeLedger(STASH + "070010a5d4e8070010a5d4e80000");
  assert.equal(ledger.total, 1000n * G);
  assert.equal(ledger.active, 1000n * G);
  assert.deepEqual(ledger.unlocking, []);
  assert.deepEqual(decodeValidatorPrefs("0x0000"), {commission: 0, blocked: false});
  const expo = decodeExposure("0x070010a5d4e8070010a5d4e80000000000000000");
  assert.equal(expo.own, 1000n * G);
  assert.equal(expo.nominators, 0);
  const pts = decodeRewardPoints("0x6009000004" + STASH.slice(2) + "60090000");
  assert.equal(pts.total, 2400);
  assert.equal([...pts.individual.values()][0], 2400);
  assert.deepEqual(decodeActiveEra("0x0800000001f75f1b60a2010000"), {index: 8, start: 0x01a2601b5ff7});
  assert.equal(decodePayee("0x00"), "Staked");
  assert.equal(decodePayee("0x04"), "None");
  assert.ok(decodePayee("0x03" + STASH.slice(2)).Account.startsWith("5"));
});

test("offers decode with their owner as an SS58 address", () => {
  const offer = "0x04" + "2a00000000000000" + STASH.slice(2) + "0300" + "01" + "00ca9a3b00000000" + "0100000014000000" + "00" + "8096980000000000" + "0500000000000000";
  const [o] = decodeOffers(offer);
  assert.equal(o.id, 42);
  assert.equal(o.netuid, 3);
  assert.equal(o.side, "Sell");
  assert.equal(o.amount, G);
  assert.deepEqual(o.price, {n: 1, d: 20});
  assert.equal(o.stakeTo, null);
  assert.ok(o.owner.startsWith("5"));
});

test("storage keys match the chain's", () => {
  // Staking.Validators key for the dev validator, as returned by state_getKeysPaged.
  assert.equal(storageKey("Staking", "Validators", [twox64Concat, enc.account("0x" + STASH.slice(2))]).slice(66), "36a7ca467782a60e" + STASH.slice(2));
  assert.equal(storageKey("System", "Account", [blake2_128Concat, enc.account("0x" + STASH.slice(2))]).slice(66), "1fa9e5a2bf6e845d886d47a14c78eef8" + STASH.slice(2));
});

test("mock chain: books stay ordered and trades move them", async () => {
  const m = createMock({autoTick: false, now: 1_800_000_000_000});
  const before = (await m.trades(1)).length;
  for (let k = 0; k < 30; k++) m.tick();
  for (const n of [1, 2, 3, 6, 7, 8]) {
    const book = await m.book(n);
    assert.ok(isOrdered(book), "SN" + n + " book is ordered");
    assert.ok(book.bids.length && book.asks.length);
  }
  assert.ok((await m.trades(1)).length > before);
  assert.equal(m.head().best, 412_880 + 30);
});

test("mock chain: a fill-or-cancel buy fills against the asks and refunds the rest", async () => {
  const m = createMock({autoTick: false, now: 1_800_000_000_000});
  const me = "5Me".padEnd(48, "x");
  const before = await m.account(me);
  const book = await m.book(1);
  const q = quoteBuy(book, {spend: 5n * G});
  const res = m.execute(me, {pallet: "OrderBook", method: "place_offer", args: {netuid: 1, side: "Buy", amount: String(5n * G), price: q.worst, stake_to: null, from_hotkey: null, on_limit: "Cancel"}});
  const trades = res.events.filter(e => e.name === "Trade");
  assert.ok(trades.length >= 1);
  const got = trades.reduce((s, t) => s + BigInt(t.data.alpha), 0n);
  assert.equal(got, q.alpha);
  const after = await m.account(me);
  const stock = after.alpha.find(a => a.netuid === 1);
  assert.equal(stock.free, got);
  assert.equal(before.free - after.free, q.silt + res.fee);
});

test("mock chain: a resting limit order can be cancelled for a full refund", async () => {
  const m = createMock({autoTick: false, now: 1_800_000_000_000});
  const me = "5Me".padEnd(48, "x");
  const start = (await m.account(me)).free;
  const res = m.execute(me, {pallet: "OrderBook", method: "place_offer", args: {netuid: 2, side: "Buy", amount: String(2n * G), price: {n: 1, d: 1000}, stake_to: null, from_hotkey: null, on_limit: "Rest"}});
  const id = res.events.find(e => e.name === "OfferPlaced").data.offer_id;
  assert.ok((await m.offersOf(me)).some(o => String(o.id) === id));
  m.execute(me, {pallet: "OrderBook", method: "cancel_offer", args: {offer_id: id}});
  assert.equal((await m.account(me)).free, start - 2n * res.fee);
  assert.ok(!(await m.offersOf(me)).some(o => String(o.id) === id));
});

test("mock chain: staking and unstaking", async () => {
  const m = createMock({autoTick: false, now: 1_800_000_000_000});
  const me = "5Me".padEnd(48, "x");
  m.execute(me, {pallet: "Staking", method: "bond_extra", args: {max_additional: String(10n * G)}});
  assert.equal((await m.account(me)).staking.bonded, 310n * G);
  m.execute(me, {pallet: "Staking", method: "unbond", args: {value: String(60n * G)}});
  assert.equal((await m.account(me)).staking.bonded, 250n * G);
  assert.throws(() => m.execute(me, {pallet: "AutoBuy", method: "set_plan", args: {plan: [[1, 20]]}}), /not supported/);
  assert.throws(() => m.execute(me, {pallet: "Balances", method: "transfer_keep_alive", args: {}}), /not supported/);
});

// Optional: against a running dev node. SILT_DEV_WS=ws://127.0.0.1:29971 node --test …
test("v2 reader against a live dev node", {skip: !process.env.SILT_DEV_WS}, async () => {
  const src = await createV2({endpoint: process.env.SILT_DEV_WS, eraMs: 3600e3});
  try {
    const markets = await src.markets();
    assert.ok(Array.isArray(markets));
    for (const mk of markets) if (mk.bid && mk.ask) assert.ok(mk.bid.n / mk.bid.d < mk.ask.n / mk.ask.d);
    const st = await src.staking();
    assert.ok(st.era.index >= 0);
    assert.ok((await src.registration()).burn > 0n);
    if (st.validators[0]) assert.ok((await src.account(st.validators[0].stash)).free >= 0n);
    assert.equal(hex(new Uint8Array([1])), "0x01");
    // Fee ceilings come from the chain for every call shape siltapp sends.
    const A = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY";
    for (const c of [
      {pallet: "OrderBook", method: "place_offer", args: {netuid: 1, side: "Buy", amount: "1000000", price: {n: 1, d: 1}, stake_to: null, from_hotkey: null, on_limit: "Rest"}},
      {pallet: "OrderBook", method: "cancel_offer", args: {offer_id: "1"}},
      {pallet: "Staking", method: "bond", args: {value: "1000000000", payee: "Staked"}},
      {pallet: "Staking", method: "nominate", args: {targets: [A]}},
      {pallet: "SubtensorModule", method: "register_network", args: {hotkey: A}},
    ]) {
      const f = await src.feeCeiling(c);
      assert.ok(f > 0n && f < 1_000_000_000n, `${c.pallet}.${c.method}: ${f}`);
    }
    assert.equal(await src.feeCeiling({pallet: "OrderBook", method: "no_such_call", args: {}}), null);
  } finally { src.close(); }
});

test("subnet ticker from the identity's additional field: letters only, never SILT", async () => {
  const {tickerFrom} = await import("./v2.mjs");
  assert.equal(tickerFrom("ticker=orca"), "ORCA");
  assert.equal(tickerFrom("x=1; ticker=NOVA"), "NOVA");
  assert.equal(tickerFrom("x=1; ticker=NOVA2"), null); // digits are not allowed
  assert.equal(tickerFrom("ticker=SILT"), null);
  assert.equal(tickerFrom("myticker=ABC"), null);
  assert.equal(tickerFrom("ticker=<b>"), null);
  assert.equal(tickerFrom(""), null);
});

test("reservedForOrders: the stake is a hold, so it is not counted again as reserved", () => {
  const G = 1_000_000_000n;
  assert.equal(reservedForOrders(1000n * G, 1000n * G), 0n);          // a validator with 1,000 staked and no orders
  assert.equal(reservedForOrders(1030n * G + 10_000_000n, 1000n * G), 30n * G + 10_000_000n); // plus a buy order and its deposit
  assert.equal(reservedForOrders(0n, 5n * G), 0n);                      // never below zero
});

test("staking storage names match the chain (a wording pass once renamed Nominators to Stakers)", async () => {
  const src = await (await import("node:fs/promises")).readFile(new URL("./v2.mjs", import.meta.url), "utf8");
  assert.ok(!/"Staking",\s*"Stakers"/.test(src), "Staking.Stakers does not exist; the item is Staking.Nominators");
  assert.ok(/"Staking",\s*"Nominators"/.test(src));
});
