// A deterministic mock Silt v2 chain for building and testing the portal before the dev chain
// has markets. Same interface as data/v2.mjs (see data/index.mjs), plus `execute`, which the
// mock wallet uses to apply a call. Every 3 s "block" the books move and a few trades happen.
const addr = (tag, i) => ("5Mock" + tag + String(i).padStart(2, "0") + "x".repeat(48)).slice(0, 48); // same hotkeys as mock-detail.mjs
// Never served as real data: the bar shows "Demo data" whenever this source is active.
import {GRAIN, price, fitPrice, priceValue, siltFor, alphaFor, comparePrice, samePrice, subnetLetter} from "../lib/units.mjs";
import {midPrice, spread, depthWithin} from "../lib/book.mjs";

import {mockDetail} from "./mock-detail.mjs";
import {MOCK_MAIN, mockAccountsPage, mockAccountRoles} from "./mock-accounts.mjs";
import {earningsOf} from "../lib/hotkey-earnings.mjs";
const G = GRAIN;
const BLOCK_MS = 3000;
const ERA_MS = 24 * 3600 * 1000;
const DEPOSIT = 10_000_000n; // OrderBookOfferDeposit, 0.01 SILT
const MIN_OFFER = 1_000_000n;
const PER_BLOCK = 250_000_000n; // 0.25 SILT a block, all to staking
const FEE = 3_100_000n;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const toPrice = v => fitPrice(BigInt(Math.max(1, Math.round(v * 1e9))), G, "nearest");
const tokens = (r, lo, hi) => BigInt(Math.round((lo + r() * (hi - lo)) * 1000)) * (G / 1000n);
const fakeAddress = i => ("5MockTrader" + i).padEnd(48, "x"); // display only, not a valid address

const SUBNETS = [
  {netuid: 1, ticker: "STOCK", name: "Stocktensor", glyph: "α", price: 0.0512, supply: 620_000, about: "Forecasts graded against the market", activity: 1},
  {netuid: 2, ticker: "VEC", name: "Vectors", glyph: "β", price: 0.01844, supply: 1_000_000, about: "Embedding search", activity: .8},
  {netuid: 3, ticker: "SCI", name: "Science", glyph: "γ", price: 0.00977, supply: 1_000_000, about: "Open lab results", activity: .5},
  {netuid: 4, ticker: null, name: "", glyph: "δ", price: 0.0041, supply: 250_000, about: "", activity: .1},
  {netuid: 5, ticker: "EPSI", name: "Epsilon", glyph: "ε", price: null, supply: 40_000, about: "Just registered: asks only", activity: 0},
  {netuid: 6, ticker: "ORBIT", name: "Orbit", glyph: "ζ", price: 0.0233, supply: 410_000, about: "Satellite imagery labels", activity: .6},
  {netuid: 7, ticker: "LUMEN", name: "Lumen", glyph: "η", price: 0.1307, supply: 180_000, about: "Inference at the edge", activity: .7},
  {netuid: 8, ticker: "FERN", name: "Fern", glyph: "θ", price: 0.00288, supply: 2_100_000, about: "Plant phenotype data", activity: .3},
];

const ALL_VALIDATORS = [
  {stash: "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY", name: "Silt-One", commission: .05, self: 1000n * G, active: true},
  {stash: "5DAAnrj7VHTznn2AWBemMuyBwZWs6FNFjdyVXUeYum3PTXFy", name: "quarry", commission: .03, self: 1000n * G, active: false},
  {stash: "5HGjWAeFDfFCWPsjFQdVV2Msvz2XtMktvgocEZcCj68kUMaw", name: "basin", commission: .10, self: 1500n * G, active: false},
  {stash: "5FLSigC9HGRKVhB9FiEo4Y3koPsNmBmLJbpXg2mp1hXcS59Y", name: "", commission: .01, self: 1000n * G, active: false},
];

export function createMock({seed = 7, now = Date.now(), autoTick = true, startBlock = 412_880, heightOffset = 0} = {}) {
  // Mainnet at launch: one validator, no subnets, no markets (globalThis.__SILT_MOCK_LAUNCH, for tests and screenshots).
  const launch = !!globalThis.__SILT_MOCK_LAUNCH;
  const VALIDATORS = launch ? ALL_VALIDATORS.slice(0, 1) : ALL_VALIDATORS;
  const r = rng(seed);
  const genesis = "0x" + "5e".repeat(32);
  const t0 = now;
  let head = {best: startBlock, finalized: startBlock - 2, time: now};
  const listeners = {head: new Set(), book: new Map(), trades: new Map(), account: new Map(), markets: new Set()};
  let offerSeq = 9000, txSeq = 1;

  // ---- Markets -----------------------------------------------------------------------------
  const markets = new Map();
  for (const s of launch ? [] : SUBNETS) {
    const m = {...s, bids: [], asks: [], trades: [], candles: [], supplyG: BigInt(s.supply) * G, owner: s.netuid === 8 ? MOCK_MAIN : fakeAddress(s.netuid), // the mock wallet owns SN8, so the owner's identity form can be tried
      registeredAt: 400_000 + s.netuid * 1300, last: s.price ? toPrice(s.price) : null};
    if (s.price) {
      seedBook(m, s.price);
      seedHistory(m, s.price);
    } else {
      // Asks only, never traded.
      for (let k = 0; k < 5; k++) m.asks.push(offer({owner: m.owner, netuid: m.netuid, side: "Sell", amount: tokens(r, 5, 20), price: toPrice(0.02 * (1 + k * 0.05))}));
    }
    markets.set(s.netuid, m);
  }
  let burn = 4n * G;

  function offer(o) { return {id: offerSeq++, block: head.best - Math.floor(r() * 500), ...o, original: o.amount}; }
  function seedBook(m, p) {
    const sp = 0.003 + r() * 0.01;
    for (let k = 0; k < 16; k++) {
      const step = 1 + sp / 2 + k * (0.002 + r() * 0.004);
      m.asks.push(offer({owner: fakeAddress(100 + k), netuid: m.netuid, side: "Sell", amount: tokens(r, 50, 900) * BigInt(Math.max(1, Math.round(1 / (p * 40)))) , price: toPrice(p * step)}));
      m.bids.push(offer({owner: fakeAddress(200 + k), netuid: m.netuid, side: "Buy", amount: tokens(r, 4, 45), price: toPrice(p / step)}));
    }
    sortBook(m);
  }
  function seedHistory(m, p) {
    // 7 days of hourly candles walking back from today's price, plus recent trades.
    const hours = 24 * 7;
    let v = p * (0.82 + r() * 0.3);
    const startSec = Math.floor((t0 - hours * 3600e3) / 3600e3) * 3600;
    for (let h = 0; h < hours; h++) {
      const drift = (p - v) / (hours - h) ;
      const open = v;
      v = Math.max(p * 0.2, v + drift + v * (r() - 0.5) * 0.03);
      const hi = Math.max(open, v) * (1 + r() * 0.01), lo = Math.min(open, v) * (1 - r() * 0.01);
      m.candles.push({time: startSec + h * 3600, open, high: hi, low: lo, close: v, volume: Math.round((20 + r() * 300) * m.activity)});
    }
    m.candles[m.candles.length - 1].close = p;
    for (let k = 0; k < 40; k++) {
      const pr = toPrice(p * (1 + (r() - 0.5) * 0.01));
      const alpha = tokens(r, 1, 300);
      m.trades.push({block: head.best - k * 3 - Math.floor(r() * 3), time: now - k * 9000, price: pr, alpha, silt: siltFor(alpha, pr), side: r() > .5 ? "Buy" : "Sell"});
    }
  }
  function sortBook(m) {
    m.bids.sort((a, b) => comparePrice(b.price, a.price) || a.id - b.id);
    m.asks.sort((a, b) => comparePrice(a.price, b.price) || a.id - b.id);
  }
  function levels(list) {
    const out = [];
    for (const o of list) {
      const last = out[out.length - 1];
      if (last && samePrice(last.price, o.price)) { last.amount += o.amount; last.offers++; }
      else out.push({price: o.price, amount: o.amount, offers: 1});
    }
    return out;
  }
  const bookOf = (netuid, depth = 50) => {
    const m = markets.get(netuid);
    if (!m) throw new Error("No such subnet.");
    return {netuid, block: head.best, bids: levels(m.bids).slice(0, depth), asks: levels(m.asks).slice(0, depth)};
  };

  // ---- Matching (taker against makers, at the maker's price) ---------------------------------
  function match(m, taker) {
    const events = [];
    const makers = taker.side === "Buy" ? m.asks : m.bids;
    while (taker.amount > 0n && makers.length) {
      const mk = makers[0];
      const crosses = taker.side === "Buy" ? comparePrice(mk.price, taker.price) <= 0 : comparePrice(mk.price, taker.price) >= 0;
      if (!crosses) break;
      let alpha, silt;
      if (taker.side === "Buy") {
        alpha = alphaFor(taker.amount, mk.price); if (alpha > mk.amount) alpha = mk.amount;
        if (alpha === 0n) break;
        silt = siltFor(alpha, mk.price, "up");
        mk.amount -= alpha; taker.amount -= silt;
      } else {
        const cap = alphaFor(mk.amount, mk.price);
        alpha = taker.amount < cap ? taker.amount : cap;
        if (alpha === 0n) { makers.shift(); continue; }
        silt = siltFor(alpha, mk.price);
        mk.amount -= silt; taker.amount -= alpha;
      }
      settleMaker(mk, alpha, silt);
      const trade = {block: head.best + 1, time: Date.now(), price: mk.price, alpha, silt, side: taker.side, maker: mk.owner, taker: taker.owner, makerOffer: mk.id};
      m.trades.unshift(trade); m.trades.length = Math.min(m.trades.length, 300);
      m.last = mk.price;
      addToCandle(m, trade);
      events.push({pallet: "OrderBook", name: "Trade", data: {netuid: m.netuid, price: mk.price, alpha: String(alpha), silt: String(silt), maker_offer_id: String(mk.id), taker_side: taker.side, maker: mk.owner, taker: taker.owner}});
      const dust = taker.side === "Buy" ? mk.amount < MIN_OFFER : mk.amount < MIN_OFFER;
      if (mk.amount === 0n || dust) { makers.shift(); closeOffer(mk); }
    }
    return events;
  }
  function addToCandle(m, t) {
    const sec = Math.floor(t.time / 1000 / 3600) * 3600, v = priceValue(t.price), last = m.candles[m.candles.length - 1];
    const vol = Number(t.silt) / 1e9;
    if (last && last.time === sec) { last.high = Math.max(last.high, v); last.low = Math.min(last.low, v); last.close = v; last.volume += vol; }
    else m.candles.push({time: sec, open: last?.close ?? v, high: v, low: v, close: v, volume: vol});
  }

  // ---- Accounts ------------------------------------------------------------------------------
  const accounts = new Map();
  function acct(address) {
    if (!accounts.has(address)) {
      const a = {free: globalThis.__SILT_MOCK_FREE !== undefined ? BigInt(globalThis.__SILT_MOCK_FREE) * G : 412_600_000_000n, /* tests can start with little SILT */ reserved: 0n, alpha: new Map(), offers: [], activity: [],
        staking: {bonded: globalThis.__SILT_MOCK_BONDED !== undefined ? BigInt(globalThis.__SILT_MOCK_BONDED) * G : 300n * G, nominations: globalThis.__SILT_MOCK_BONDED !== undefined ? [] : [VALIDATORS[0].stash], payee: globalThis.__SILT_MOCK_PAYEE ?? "Staked" /* tests can start with another payee */, nominatedIn: globalThis.__SILT_MOCK_NOMINATED_IN ?? 11 /* the round the validators were chosen in */, rewards: globalThis.__SILT_MOCK_NO_REWARDS ? [] : [
          {era: 11, stake: 300n * G, reward: 34_860_000_000n, claimed: true, validator: VALIDATORS[0].stash},
          {era: 10, stake: 300n * G, reward: 36_100_000_000n, claimed: false, validator: VALIDATORS[0].stash},
          {era: 9, stake: 200n * G, reward: 22_410_000_000n, claimed: true, validator: VALIDATORS[0].stash},
          // Found from chain state, not the indexer: no amount known until it is paid.
          {era: 7, stake: null, reward: null, claimed: false, validator: VALIDATORS[0].stash}]},
        nonce: 0};
      a.alpha.set(1, {free: 0n, staked: 5_210_400_000_000n});
      a.alpha.set(2, {free: 1_350n * G, staked: 0n});
      accounts.set(address, a);
      // Two resting orders of this account's own.
      const stock = markets.get(1), vec = markets.get(2);
      const bid = offer({owner: address, netuid: 1, side: "Buy", amount: 30n * G, price: toPrice(0.05)}); bid.block = head.best - 278;
      stock.bids.push(bid); a.free -= DEPOSIT; a.reserved += 30n * G + DEPOSIT;
      const ask = offer({owner: address, netuid: 2, side: "Sell", amount: 650n * G, price: toPrice(0.0199)}); ask.block = head.best - 930; ask.original = 1000n * G;
      vec.asks.push(ask); a.reserved += DEPOSIT; a.free -= DEPOSIT;
      sortBook(stock); sortBook(vec);
      a.activity.push(
        {hash: "0x31aa" + "0".repeat(56) + "0be4", block: head.best - 278, kind: "Limit buy", summary: "30 SILT for STOCK at 0.05000 · resting", fee: FEE, status: "final"},
        {hash: "0x9f02" + "0".repeat(56) + "c1d0", block: head.best - 2866, kind: "Stake", summary: "Bonded 100 SILT · nominated Silt-One", fee: 2_900_000n, status: "final"},
        {hash: "0x55c3" + "0".repeat(56) + "a91e", block: head.best - 3328, kind: "Cancel order", summary: "VEC sell · refunded 100 VEC + 0.01 SILT deposit", fee: 1_800_000n, status: "final"});
    }
    return accounts.get(address);
  }
  function alphaOf(a, netuid) { if (!a.alpha.has(netuid)) a.alpha.set(netuid, {free: 0n, staked: 0n}); return a.alpha.get(netuid); }
  function settleMaker(mk, alpha, silt) {
    const a = accounts.get(mk.owner); if (!a) return;
    if (mk.side === "Buy") { a.reserved -= silt; alphaOf(a, mk.netuid).staked += alpha; }
    else { a.free += silt; }
  }
  function closeOffer(mk) {
    const a = accounts.get(mk.owner); if (!a) return;
    if (mk.side === "Buy") { a.reserved -= mk.amount + DEPOSIT; a.free += mk.amount + DEPOSIT; }
    else { a.reserved -= DEPOSIT; a.free += DEPOSIT; alphaOf(a, mk.netuid).free += mk.amount; }
    mk.amount = 0n;
  }
  const ownOffers = address => [...markets.values()].flatMap(m => [...m.bids, ...m.asks]).filter(o => o.owner === address)
    .map(o => ({id: o.id, netuid: o.netuid, side: o.side, amount: o.amount, original: o.original, price: o.price, block: o.block}))
    .sort((a, b) => b.block - a.block);

  // ---- Staking -------------------------------------------------------------------------------
  const era = () => {
    const eraStart = t0 - 9.66 * 3600e3;
    const elapsed = Math.max(0, (head.time ?? Date.now()) - eraStart);
    return {index: 12 + Math.floor(elapsed / ERA_MS), startMs: eraStart + Math.floor(elapsed / ERA_MS) * ERA_MS, lengthMs: ERA_MS};
  };
  const backing = new Map(VALIDATORS.map(v => [v.stash, v.self]));
  backing.set(VALIDATORS[0].stash, 61_402n * G);
  const points = () => Math.round(((head.time ?? Date.now()) - era().startMs) / BLOCK_MS) * 20;

  // ---- Blocks --------------------------------------------------------------------------------
  function tick() {
    head = {best: head.best + 1, finalized: head.best - 1, time: (head.time ?? Date.now()) + BLOCK_MS};
    for (const m of markets.values()) {
      if (!m.last || r() > m.activity) continue;
      const n = 1 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) {
        const buy = r() > 0.5;
        const mid = midPrice(bookOf(m.netuid, 2)) ?? priceValue(m.last);
        const taker = buy ? {owner: fakeAddress(900), side: "Buy", amount: tokens(r, 0.2, 6), price: toPrice(mid * 1.02)}
          : {owner: fakeAddress(901), side: "Sell", amount: tokens(r, 2, 120), price: toPrice(mid * 0.98)};
        match(m, taker);
      }
      // Makers refill near the touch.
      const mid = midPrice(bookOf(m.netuid, 2)) ?? priceValue(m.last);
      while (m.asks.length < 16) m.asks.push(offer({owner: fakeAddress(300 + Math.floor(r() * 50)), netuid: m.netuid, side: "Sell", amount: tokens(r, 50, 700), price: toPrice(mid * (1.002 + r() * 0.03))}));
      while (m.bids.length < 16) m.bids.push(offer({owner: fakeAddress(400 + Math.floor(r() * 50)), netuid: m.netuid, side: "Buy", amount: tokens(r, 3, 40), price: toPrice(mid / (1.002 + r() * 0.03))}));
      sortBook(m);
    }
    emit();
  }
  function emit() {
    for (const cb of listeners.head) cb({...head});
    for (const [netuid, set] of listeners.book) { const b = bookOf(netuid); for (const cb of set) cb(b); }
    for (const [netuid, set] of listeners.trades) { const t = markets.get(netuid).trades.slice(0, 50); for (const cb of set) cb(t); }
    for (const [address, set] of listeners.account) { const a = accountView(address); for (const cb of set) cb(a); }
    if (listeners.markets.size) { const ms = marketList(); for (const cb of listeners.markets) cb(ms); }
  }
  let timer = null;
  const start = () => { if (!timer) timer = setInterval(tick, BLOCK_MS); };
  if (autoTick) start();

  const subscribe = (map, key, cb, first) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(cb);
    queueMicrotask(() => cb(first()));
    return () => map.get(key)?.delete(cb);
  };

  // ---- Views ---------------------------------------------------------------------------------
  function stats24(m) {
    const since = Date.now() - 24 * 3600e3;
    const recent = m.candles.filter(c => c.time * 1000 >= since);
    if (!m.last || !recent.length) return {change24h: null, volume24h: m.last ? 0n : null, high24h: null, low24h: null, trades24h: 0};
    const open = recent[0].open, close = priceValue(m.last);
    return {change24h: close / open - 1, volume24h: BigInt(Math.round(recent.reduce((s, c) => s + c.volume, 0) * 1e3)) * (G / 1000n),
      high24h: Math.max(...recent.map(c => c.high), close), low24h: Math.min(...recent.map(c => c.low), close), trades24h: Math.round(recent.reduce((s, c) => s + c.volume, 0) / 7)};
  }
  // A few mock subnets carry a full identity (links, logo) so the pages can be checked; the rest have none.
  const IDENT = {1: {url: "https://stocktensor.example", github: "stocktensor/forecasts", discord: "discord.gg/stocktensor", contact: "hello@stocktensor.example", logoUrl: "https://stocktensor.example/logo.png"},
    2: {url: "https://vectors.example", github: "https://github.com/vectors-dev/search", discord: "", contact: "https://vectors.example/contact", logoUrl: "https://vectors.example/logo.png"}};
  const mockIdentity = m => ({url: "", github: "", discord: "", contact: "", logoUrl: "", ...(IDENT[m.netuid] ?? {}), hasLogo: !!IDENT[m.netuid]?.logoUrl, rawName: m.name, additional: m.ticker ? "ticker=" + m.ticker : ""});
  function marketList() {
    return [...markets.values()].map(m => {
      const b = bookOf(m.netuid, 60);
      return {netuid: m.netuid, ticker: m.ticker, name: m.name, glyph: subnetLetter(m), last: m.last, supply: m.supplyG, registeredAt: m.registeredAt,
        bid: b.bids[0]?.price ?? null, ask: b.asks[0]?.price ?? null, spread: spread(b), depth: depthWithin(b, 0.02),
        cap: m.last ? siltFor(m.supplyG, m.last) : null, hasLogo: !!IDENT[m.netuid]?.logoUrl, ...stats24(m)};
    });
  }
  function accountView(address) {
    const a = acct(address);
    return {address, free: a.free, reserved: a.reserved, frozen: 0n,
      alpha: [...a.alpha.entries()].filter(([, v]) => v.free || v.staked).map(([netuid, v]) => ({netuid, free: v.free, staked: v.staked, stakes: v.staked ? [{hotkey: addr("hk" + netuid + "u", 0), amount: v.staked}] : [],
        inOrders: ownOffers(address).filter(o => o.netuid === netuid && o.side === "Sell").reduce((s, o) => s + o.amount, 0n)})),
      offers: ownOffers(address),
      staking: {bonded: a.staking.bonded, unlocking: (globalThis.__SILT_MOCK_UNLOCKING ?? []).map(u => ({value: BigInt(u.value) * G, era: u.era})), nominations: [...a.staking.nominations], nominatedIn: a.staking.nominatedIn ?? null, payee: a.staking.payee, rewards: a.staking.rewards.map(x => ({...x}))}};
  }

  // ---- Calls (used by the mock wallet) -------------------------------------------------------
  const fail = (code, message) => { const e = new Error(message); e.chain = code; throw e; };
  function execute(address, {pallet, method, args}, {hash} = {}) {
    const a = acct(address);
    if (a.free < FEE) fail("InsufficientFee", "Not enough SILT for the fee.");
    a.free -= FEE;
    const events = [];
    let summary = "", kind = method;
    const key = pallet + "." + method;
    try {
      switch (key) {
        case "OrderBook.place_offer": {
          const m = markets.get(Number(args.netuid)) ?? fail("ChainError", "SubtensorModule.SubnetNotExists");
          const amount = BigInt(args.amount), p = price(args.price.n, args.price.d);
          if (amount < MIN_OFFER) fail("ChainError", "OrderBook.OfferTooSmall: below the minimum offer");
          const buy = args.side === "Buy";
          if (buy) { if (a.free < amount + DEPOSIT) fail("ChainError", "OrderBook.InsufficientBalance"); a.free -= amount; }
          else { const al = alphaOf(a, m.netuid); const src = args.from_hotkey ? "staked" : "free"; if (al[src] < amount) fail("ChainError", "OrderBook.InsufficientAlpha"); al[src] -= amount; }
          const id = offerSeq++;
          events.push({pallet: "OrderBook", name: "OfferPlaced", data: {offer_id: String(id), netuid: m.netuid, side: args.side, amount: String(amount), price: p}});
          const taker = {id, owner: address, netuid: m.netuid, side: args.side, amount, price: p};
          // The mock credits bought alpha directly; the real chain stakes it per stake_to.
          const trades = match(m, taker);
          let got = 0n, paid = 0n;
          for (const t of trades) { got += BigInt(buy ? t.data.alpha : t.data.silt); paid += BigInt(buy ? t.data.silt : t.data.alpha); }
          if (buy) { const al = alphaOf(a, m.netuid); if (args.stake_to) al.staked += got; else al.free += got; }
          else a.free += got;
          events.push(...trades);
          const unit = m.ticker ?? "SN" + m.netuid;
          if (taker.amount > 0n && taker.amount >= MIN_OFFER) {   // pallet: price-stopped remainder rests under Cancel too
            if (buy) { a.reserved += taker.amount + DEPOSIT; a.free -= DEPOSIT; m.bids.push({...taker, block: head.best + 1, original: amount}); }
            else { a.reserved += DEPOSIT; a.free -= DEPOSIT; m.asks.push({...taker, block: head.best + 1, original: amount}); }
            sortBook(m);
          } else if (taker.amount > 0n) {
            if (buy) a.free += taker.amount; else alphaOf(a, m.netuid)[args.from_hotkey ? "staked" : "free"] += taker.amount;
            events.push({pallet: "OrderBook", name: "OfferClosed", data: {offer_id: String(id), reason: "Refunded", refunded: String(taker.amount)}});
          }
          kind = args.on_limit === "Cancel" ? "Swap" : buy ? "Limit buy" : "Limit sell";
          summary = buy
            ? (got ? `Bought ${fmt(got)} ${unit} for ${fmt(paid)} SILT` : `No ${unit} bought`) + (taker.amount >= MIN_OFFER ? ` · ${fmt(taker.amount)} SILT resting` : "")
            : (got ? `Sold ${fmt(paid)} ${unit} for ${fmt(got)} SILT` : `No ${unit} sold`) + (taker.amount >= MIN_OFFER ? ` · ${fmt(taker.amount)} ${unit} resting` : "");
          if (!got && args.on_limit === "Cancel") summary += ": the best price moved past your max price";
          break;
        }
        case "OrderBook.cancel_offer": {
          const id = Number(args.offer_id);
          const m = [...markets.values()].find(x => x.bids.some(o => o.id === id) || x.asks.some(o => o.id === id)) ?? fail("ChainError", "OrderBook.OfferNotFound");
          const list = m.bids.some(o => o.id === id) ? m.bids : m.asks, o = list.find(x => x.id === id);
          if (o.owner !== address) fail("ChainError", "OrderBook.NotOfferOwner");
          list.splice(list.indexOf(o), 1);
          const amount = o.amount; closeOffer(o);
          events.push({pallet: "OrderBook", name: "OfferClosed", data: {offer_id: String(id), reason: "Cancelled"}});
          kind = "Cancel order"; summary = `${m.ticker ?? "SN" + m.netuid} ${o.side === "Buy" ? "buy" : "sell"} #${id} · refunded ${fmt(amount)} ${o.side === "Buy" ? "SILT" : m.ticker ?? "alpha"} + 0.01 SILT deposit`;
          break;
        }
        case "OrderBook.update_offer": {
          // Simplified: cancel and place again (the chain keeps queue priority for a smaller
          // amount at the same price; the mock doesn't).
          const id = Number(args.offer_id);
          const old = ownOffers(address).find(o => o.id === id) ?? fail("ChainError", "OrderBook.OfferNotFound");
          events.push(...execute(address, {pallet: "OrderBook", method: "cancel_offer", args: {offer_id: id}}).events);
          a.free += FEE; a.activity.shift(); // one fee and one row for the whole update
          if (BigInt(args.new_amount) > 0n) {
            events.push(...execute(address, {pallet: "OrderBook", method: "place_offer", args: {netuid: old.netuid, side: old.side, amount: args.new_amount, price: args.new_price, stake_to: null, from_hotkey: null, on_limit: "Rest"}}).events);
            a.free += FEE; a.activity.shift();
          }
          kind = "Edit order"; summary = BigInt(args.new_amount) > 0n ? `Order #${id} changed` : `Order #${id} cancelled`;
          break;
        }
        case "Staking.bond": case "Staking.bond_extra": {
          const v = BigInt(args.value ?? args.max_additional);
          if (a.free < v) fail("ChainError", "Balances.InsufficientBalance");
          if (key === "Staking.bond" && a.staking.bonded > 0n) fail("ChainError", "Staking.AlreadyBonded");
          a.free -= v; a.staking.bonded += v; if (args.payee) a.staking.payee = args.payee;
          backing.set(a.staking.nominations[0] ?? VALIDATORS[0].stash, (backing.get(a.staking.nominations[0] ?? VALIDATORS[0].stash) ?? 0n) + v);
          events.push({pallet: "Staking", name: "Bonded", data: {stash: address, amount: String(v)}});
          kind = "Stake"; summary = `Bonded ${fmt(v)} SILT`;
          break;
        }
        case "Staking.unbond": {
          const v = BigInt(args.value);
          if (a.staking.bonded < v) fail("ChainError", "Staking.InsufficientBond");
          a.staking.bonded -= v; a.free += v;
          events.push({pallet: "Staking", name: "Unbonded", data: {stash: address, amount: String(v)}}, {pallet: "Staking", name: "Withdrawn", data: {stash: address, amount: String(v)}});
          kind = "Unstake"; summary = `Unstaked ${fmt(v)} SILT (free now; this round’s reward on it is forfeited)`;
          break;
        }
        case "Staking.nominate": {
          const t = args.targets ?? [];
          if (!t.length || t.length > 16) fail("BadArgs", "targets: 1 to 16 validators");
          if (a.staking.bonded === 0n) fail("ChainError", "Staking.NotController");
          a.staking.nominations = [...t];
          { const e = era(); a.staking.nominatedIn = e.index + ((globalThis.__SILT_MOCK_LOCKED ?? (e.startMs + e.lengthMs - (head.time ?? Date.now()) <= 4 * 3600e3)) ? 1 : 0); }
          kind = "Stake behind"; summary = `Nominated ${t.map(s => VALIDATORS.find(v => v.stash === s)?.name || s.slice(0, 6)).join(", ")}`;
          break;
        }
        case "Staking.chill": a.staking.nominations = []; kind = "Stop backing"; summary = "Stopped backing; the bond stays"; break;
        case "Staking.set_payee": a.staking.payee = args.payee; kind = "Reward destination"; summary = "Rewards go to " + (typeof args.payee === "string" ? args.payee : "another account"); break;
        case "Staking.payout_stakers": {
          const row = a.staking.rewards.find(x => x.era === Number(args.era) && !x.claimed);
          if (!row) fail("ChainError", "Staking.AlreadyClaimed");
          row.reward ??= 31_000_000_000n; row.claimed = true;
          if (a.staking.payee === "Staked") a.staking.bonded += row.reward; else a.free += row.reward;
          events.push({pallet: "Staking", name: "Rewarded", data: {stash: address, amount: String(row.reward)}});
          kind = "Claim reward"; summary = `Round ${row.era}: +${fmt(row.reward)} SILT`;
          break;
        }
        case "SubtensorModule.stake_alpha": case "SubtensorModule.unstake_alpha": {
          const al = alphaOf(a, Number(args.netuid)), v = BigInt(args.amount), staking = method === "stake_alpha";
          if ((staking ? al.free : al.staked) < v) fail("ChainError", "SubtensorModule.NotEnoughStake");
          if (staking) { al.free -= v; al.staked += v; } else { al.staked -= v; al.free += v; }
          const m = markets.get(Number(args.netuid));
          kind = staking ? "Stake subnet token" : "Unstake subnet token"; summary = `${staking ? "Staked" : "Unstaked"} ${fmt(v)} ${m?.ticker ?? "SN" + args.netuid}`;
          break;
        }
        case "SubtensorModule.set_subnet_identity": {
          const m = markets.get(Number(args.netuid));
          if (!m || m.owner !== address) fail("ChainError", "SubtensorModule.NotSubnetOwner");
          m.name = args.subnet_name; m.about = args.description;
          IDENT[m.netuid] = {url: args.subnet_url, github: args.github_repo, discord: args.discord, contact: args.subnet_contact, logoUrl: args.logo_url};
          kind = "Set subnet identity"; summary = `Updated the identity of SN${m.netuid}`;
          break;
        }
        case "SubtensorModule.register_network": {
          if (a.free < burn) fail("ChainError", "SubtensorModule.CannotAffordLockCost");
          a.free -= burn;
          const netuid = markets.size ? Math.max(...markets.keys()) + 1 : 1;
          const glyphs = "ικλμνξοπρστυφχψω";
          markets.set(netuid, {netuid, ticker: null, name: "", glyph: glyphs[(netuid - 9) % glyphs.length], about: "", activity: 0, bids: [], asks: [], trades: [], candles: [], supplyG: 0n, owner: address, registeredAt: head.best + 1, last: null});
          events.push({pallet: "SubtensorModule", name: "NetworkAdded", data: {netuid, burned: String(burn)}});
          kind = "Register subnet"; summary = `Registered SN${netuid}; burned ${fmt(burn)} SILT`;
          burn *= 2n;
          break;
        }
        default: fail("UnsupportedCall", key + " is not supported");
      }
    } catch (e) {
      a.activity.unshift({hash: hash ?? txHash(), block: head.best + 1, kind, summary: e.message, fee: FEE, status: "failed"});
      throw e;
    }
    a.nonce++;
    const tx = {hash: hash ?? txHash(), block: head.best + 1, kind, summary, fee: FEE, status: "in-block"};
    a.activity.unshift(tx);
    queueMicrotask(emit);
    return {events, fee: FEE, block: head.best + 1, tx, summary};
  }
  const txHash = () => "0x" + (txSeq++).toString(16).padStart(8, "0") + Math.floor(r() * 2 ** 32).toString(16).padStart(8, "0").repeat(7);
  const fmt = g => (Number(g) / 1e9).toLocaleString("en-US", {maximumFractionDigits: 4});

  // ---- Explorer: made-up blocks around what happened in this demo -------------------------------
  // Each block has its time inherent, the demo's own transactions and some trades on the markets.
  const hashOf = n => "0x" + (n >>> 0).toString(16).padStart(8, "0").repeat(8);
  function mockBlock(id) {
    const height = typeof id === "number" ? id : [...Array(64).keys()].map(k => head.best - k).find(n => hashOf(n) === id);
    if (height === undefined || height < 0 || height > head.best) return null;
    const time = head.time - (head.best - height) * BLOCK_MS;
    const extrinsics = [{idx: 0, id: `${height}-0`, hash: hashOf(height ^ 0x5a5a), signer: null, pallet: "Timestamp", method: "set", args: {now: String(time)},
      kind: "Block time", summary: new Date(time).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC"), ok: true, error: null, fee: null, events: 1}];
    for (const [address, a] of accounts) for (const x of a.activity) if (x.block === height && x.hash)
      extrinsics.push({idx: extrinsics.length, id: `${height}-${extrinsics.length}`, hash: x.hash, signer: address, pallet: "OrderBook", method: "place_offer", args: {},
        kind: x.kind, summary: x.summary, ok: x.status !== "failed", error: null, fee: x.fee ?? FEE, events: 3});
    for (const m of markets.values()) for (const t of m.trades) if (t.block === height)
      extrinsics.push({idx: extrinsics.length, id: `${height}-${extrinsics.length}`, hash: hashOf(height * 31 + extrinsics.length), signer: VALIDATORS[0].stash, pallet: "OrderBook", method: "place_offer", args: {netuid: m.netuid},
        kind: t.side === "Buy" ? "Limit buy" : "Limit sell", summary: `${t.side === "Buy" ? "Bought" : "Sold"} ${fmt(t.alpha)} ${m.ticker ?? "SN" + m.netuid} for ${fmt(t.silt)} SILT`, ok: true, error: null, fee: FEE, events: 4});
    const events = extrinsics.flatMap(x => [{i: 0, extrinsic: x.idx, pallet: "System", name: "ExtrinsicSuccess", data: {}}]).map((e, i) => ({...e, i}));
    return {height, hash: hashOf(height), parentHash: hashOf(height - 1), time, extrinsics, events, signed: extrinsics.filter(x => x.signer).length};
  }
  const mockBlocks = (n = 20) => Array.from({length: Math.min(n, head.best + 1)}, (_, k) => mockBlock(head.best - k));
  const mockTx = hash => { for (let k = 0; k < 2000 && k <= head.best; k++) { const b = mockBlock(head.best - k); const x = b.extrinsics.find(e => e.hash === hash); if (x) return {hash, block: b.height, idx: x.idx, signer: x.signer}; } return null; };

  const extra = mockDetail({G, head: () => head, markets, validators: VALIDATORS, get burn() { return burn; }, blockMs: BLOCK_MS});
  // Hotkeys of the demo account: HK_A is a miner on STOCK and a validator on VEC, HK_B a miner on SCI that the last payout didn't pay.
  const HK_A = addr("hk1u", 0), HK_B = addr("mine", 2), MOCK_HOTKEY_IDS = [HK_A, HK_B];
  const vecs = (permit, incentive, dividends, emission) => ({permits: [false, permit], incentives: [0, incentive], dividends: [0, dividends], emissions: [0n, emission], tempo: 360});
  const MOCK_HOTKEYS = {
    [HK_A]: [{netuid: 1, uid: 1, ...vecs(false, 4100, 0, 3n * G), staked: 5_210n * G}, {netuid: 2, uid: 1, ...vecs(true, 0, 9000, 11n * G / 2n), staked: 40n * G}],
    [HK_B]: [{netuid: 3, uid: 1, ...vecs(false, 10, 0, 0n), staked: 0n}],
  };
  const hotkeyView = hk => MOCK_HOTKEYS[hk]
    ? {hotkey: hk, owner: MOCK_MAIN, subnets: MOCK_HOTKEYS[hk].map(({staked, ...v}) => ({...earningsOf(v), staked}))}
    : {hotkey: hk, owner: null, subnets: []};
  return {
    kind: "mock", label: "Mock chain", genesis, heightOffset, indexer: true, feeCeiling: async () => FEE,
    blockMs: BLOCK_MS,
    head: () => ({...head}),
    onHead: cb => { listeners.head.add(cb); queueMicrotask(() => cb({...head})); return () => listeners.head.delete(cb); },
    markets: async () => marketList(),
    onMarkets: cb => { listeners.markets.add(cb); queueMicrotask(() => cb(marketList())); return () => listeners.markets.delete(cb); },
    book: async (netuid, depth) => bookOf(netuid, depth),
    onBook: (netuid, cb) => subscribe(listeners.book, netuid, cb, () => bookOf(netuid)),
    trades: async (netuid, limit = 50) => markets.get(netuid)?.trades.slice(0, limit) ?? [],
    onTrades: (netuid, cb) => subscribe(listeners.trades, netuid, cb, () => markets.get(netuid)?.trades.slice(0, 50) ?? []),
    candles: async (netuid, interval = 3600) => aggregate(markets.get(netuid)?.candles ?? [], interval),
    logoUrl: netuid => "https://indexer.mock/v1/subnet-logo/" + netuid,
    // Tests can make the first N reads fail (globalThis.__SILT_MOCK_FAIL_SUBNETS) to see a page retry without blanking.
    accounts: async page => mockAccountsPage(page),
    stakeTransfersOn: async netuid => !(globalThis.__SILT_MOCK_NO_TRANSFER ?? []).includes(netuid),
    // Two hotkeys the demo account owns: one a miner on STOCK and a validator on VEC, one a miner on SCI. __SILT_MOCK_NO_HOTKEYS: none.
    hotkeyEarnings: async hotkey => hotkeyView(hotkey),
    myHotkeys: async () => (globalThis.__SILT_MOCK_NO_HOTKEYS ? [] : MOCK_HOTKEY_IDS.map(hotkeyView)),
    indexerFrom: async () => globalThis.__SILT_MOCK_INDEX_FROM ?? 1,
    accountRoles: async address => mockAccountRoles(address),
    subnets: async () => (globalThis.__SILT_MOCK_FAIL_SUBNETS > 0 && (globalThis.__SILT_MOCK_FAIL_SUBNETS--, (() => { throw new Error("mock read failed"); })()), [...markets.values()].map(m => ({netuid: m.netuid, ticker: m.ticker, name: m.name, glyph: subnetLetter(m), about: m.about, identity: mockIdentity(m),
      owner: m.owner, registeredAt: m.registeredAt, emissionPerDay: 7200n * G, supply: m.supplyG, split: {miners: 41, validators: 41, owner: 18},
      last: m.last, tickerHistory: m.ticker ? [{ticker: m.ticker, from: m.registeredAt}] : []}))),
    registration: async () => ({burn, nextNetuid: markets.size ? Math.max(...markets.keys()) + 1 : 1, decaysToOneIn: "about 2 days if nobody registers", schedule: extra.registrationSchedule()}),
    ...Object.fromEntries(["neuronCosts", "subnetDetail", "validatorYields", "alphaHolders", "emissionHistory", "networkSeries"].map(k => [k, extra[k]])),
    // CurrentEra: one ahead of the active round during its last 4 hours (the next line-up is set). __SILT_MOCK_LOCKED forces that for tests.
    rounds: async () => { const e = era(); const late = globalThis.__SILT_MOCK_LOCKED ?? (e.startMs + e.lengthMs - (head.time ?? Date.now()) <= 4 * 3600e3); return {era: e, current: e.index + (late ? 1 : 0)}; },
    staking: async () => {
      const e = era();
      const vals = VALIDATORS.map(v => ({stash: v.stash, name: v.name, commission: v.commission, selfStake: v.self, backing: backing.get(v.stash),
        points: v.active ? points() : 0, active: v.active, blocked: false}));
      return {era: e, totalStaked: vals.filter(v => v.active).reduce((s, v) => s + v.backing, 0n), rewardPerEra: PER_BLOCK * BigInt(ERA_MS / BLOCK_MS), rewardPerDay: PER_BLOCK * BigInt(86_400_000 / BLOCK_MS),
        validators: vals, validatorCount: 1, maxNominations: 16, minValidatorBond: 1000n * G, minNominatorBond: 1n * G};
    },
    validator: async stash => {
      const v = VALIDATORS.find(x => x.stash === stash); if (!v) return null;
      const e = era();
      const noms = [...accounts].filter(([, a]) => a.staking.nominations.includes(stash)).map(([who, a]) => ({who, bonded: a.staking.bonded}));
      return {stash, name: v.name, identity: {name: v.name, url: "", description: ""}, commission: v.commission, selfStake: v.self, backing: backing.get(stash),
        points: v.active ? points() : 0, active: v.active, blocked: false, era: e, totalStaked: VALIDATORS.filter(x => x.active).reduce((s, x) => s + backing.get(x.stash), 0n),
        rewardPerDay: PER_BLOCK * BigInt(86_400_000 / BLOCK_MS), nominatorStakes: noms,
        history: Array.from({length: 6}, (_, k) => ({era: e.index - k, points: v.active ? 4000 - k * 37 : 0, total: 4800})),
        rewards: v.active ? Array.from({length: 4}, (_, k) => ({era: e.index - 1 - k, validator: stash, reward: 1_200n * G - BigInt(k) * 13n * G, block: head.best - (k + 1) * 28_800})) : []};
    },
    identity: async () => null,
    // Mock: accounts the mock chain holds or validators are known; the "old miner" wallet account is a v1 account.
    addressInfo: async list => new Map([...new Set(list)].map(a => [a, /OldMiner/.test(a) ? {known: true, v1: true, silt: null}
      : {known: !globalThis.__SILT_MOCK_UNSEEN && (accounts.has(a) || VALIDATORS.some(v => v.stash === a)), v1: false, silt: null}])), // __SILT_MOCK_UNSEEN: tests mark every address as never seen
    account: async address => accountView(address),
    onAccount: (address, cb) => subscribe(listeners.account, address, cb, () => accountView(address)),
    offersOf: async address => ownOffers(address),
    activity: async address => acct(address).activity.map(x => ({...x, status: x.status === "in-block" && x.block <= head.finalized ? "final" : x.status})),
    block: async id => mockBlock(id),
    blocks: async n => mockBlocks(n),
    onBlocks: (cb, n = 20) => { const run = () => cb(mockBlocks(n)); queueMicrotask(run); listeners.head.add(run); return () => listeners.head.delete(run); },
    tx: async hash => mockTx(hash),
    totalIssuance: async () => 2_100_000n * G,
    execute, tick, start, stop: () => { clearInterval(timer); timer = null; },
  };
}

/** Hourly candles → wider candles (interval in seconds, a multiple of 3600) or finer (synthetic). */
export function aggregate(candles, interval) {
  if (interval <= 3600) return candles.map(c => ({...c}));
  const out = [];
  for (const c of candles) {
    const t = Math.floor(c.time / interval) * interval, last = out[out.length - 1];
    if (last && last.time === t) { last.high = Math.max(last.high, c.high); last.low = Math.min(last.low, c.low); last.close = c.close; last.volume += c.volume; }
    else out.push({...c, time: t});
  }
  return out;
}
