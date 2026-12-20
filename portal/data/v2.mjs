// Silt v2 reader for the portal: one WebSocket to siltapp's own RPC node, subscriptions only.
// Same interface as data/mock.mjs (see data/index.mjs). Encodings were checked against the
// "Silt NPoS Single" dev chain (spec 500) on Dec 10.
//
// Node:   chain_subscribeNewHeads / chain_subscribeFinalizedHeads drive per-block refreshes;
//         state_call OrderBookRuntimeApi_* for the book, last price and offers;
//         state_subscribeStorage for the connected account's balances and staking.
// Indexer (optional, E9): trades, candles, 24 h stats, rewards and activity over HTTP JSON.
//         Without it those panels show "waiting for the indexer" (the methods return null).
import {readRegistry, encodeCall, describeError} from "../lib/meta.mjs";
import {siltFromDescriptor} from "../lib/address.mjs";
import {createReader} from "./chain-read.mjs";
import {readBlock, registryCache, explainBlock} from "../lib/block.mjs";
import {findUnpaid} from "./unpaid.mjs";
import {Scale, enc, hex, storageKey, twox64Concat, blake2_128Concat, identity, unhex} from "../lib/scale.mjs";
import {decodeAccountInfo, decodeLedger} from "../lib/account-decode.mjs";
import {earningsOf} from "../lib/hotkey-earnings.mjs";
export {decodeAccountInfo, decodeLedger}; // they live in lib/ so the indexer image (which ships lib/ only) can read balances too
import {spread, depthWithin} from "../lib/book.mjs";
import {siltFor, cleanSubnetName, cleanValidatorName, subnetLetter, tickerOf, dropSharedTickers} from "../lib/units.mjs";

const PER_BLOCK = 250_000_000n;

// ---- WebSocket JSON-RPC with reconnect ---------------------------------------------------------
export class Rpc {
  constructor(url, {WebSocketImpl = globalThis.WebSocket, onState = () => {}} = {}) {
    this.url = url; this.WS = WebSocketImpl; this.onState = onState;
    this.id = 1; this.pending = new Map(); this.subs = new Map(); this.closed = false; this.backoff = 500;
    this.ready = this.open();
  }
  open() {
    return new Promise((resolve, reject) => {
      const ws = new this.WS(this.url);
      this.ws = ws;
      ws.onopen = () => { this.backoff = 500; this.onState("open"); resolve(); this.resubscribe(); };
      ws.onerror = () => reject(new Error("Can't reach the Silt node at " + this.url));
      ws.onclose = () => {
        for (const p of this.pending.values()) p.reject(new Error("Connection to the Silt node closed."));
        this.pending.clear();
        if (this.closed) return;
        this.onState("reconnecting");
        setTimeout(() => { this.ready = this.open().catch(() => {}); }, this.backoff);
        this.backoff = Math.min(this.backoff * 2, 15000);
      };
      ws.onmessage = e => this.message(JSON.parse(typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data)));
    });
  }
  message(m) {
    if (m.id !== undefined && this.pending.has(m.id)) {
      const p = this.pending.get(m.id); this.pending.delete(m.id);
      m.error ? p.reject(new Error(m.error.message ?? "Node error")) : p.resolve(m.result);
    } else if (m.params?.subscription !== undefined) {
      const s = [...this.subs.values()].find(x => x.serverId === m.params.subscription);
      if (s) s.cb(m.params.result);
      else {
        // A notification can arrive in the same packet as the reply that names it: keep it.
        const early = this.early ??= new Map();
        if (!early.has(m.params.subscription)) early.set(m.params.subscription, []);
        early.get(m.params.subscription).push(m.params.result);
        if (early.size > 64) early.delete(early.keys().next().value);
      }
    }
  }
  async call(method, params = []) {
    await this.ready;
    if (this.ws.readyState !== 1) await this.ready;
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {resolve, reject});
      this.ws.send(JSON.stringify({jsonrpc: "2.0", id, method, params}));
    });
  }
  /** Subscribe; survives reconnects. Returns an unsubscribe function. */
  subscribe(method, params, unsubMethod, cb) {
    const key = this.id++;
    const s = {method, params, unsubMethod, cb, serverId: null};
    this.subs.set(key, s);
    this.call(method, params).then(id => this.attach(s, id)).catch(() => {});
    return () => { this.subs.delete(key); if (s.serverId !== null) this.call(unsubMethod, [s.serverId]).catch(() => {}); };
  }
  resubscribe() {
    for (const s of this.subs.values()) { s.serverId = null; this.call(s.method, s.params).then(id => this.attach(s, id)).catch(() => {}); }
  }
  attach(s, id) {
    s.serverId = id;
    const early = this.early?.get(id);
    if (early) { this.early.delete(id); for (const r of early) s.cb(r); }
  }
  close() { this.closed = true; this.ws?.close(); }
}

// ---- Decoders (exported for tests) ---------------------------------------------------------
const readPrice = s => ({n: s.u32(), d: s.u32()});
const readLevel = s => ({price: readPrice(s), amount: s.u64(), offers: s.u32()});
export const decodeBook = wire => { const s = new Scale(wire); const b = {bids: s.vec(readLevel, 10000), asks: s.vec(readLevel, 10000)}; s.done(); return b; };
export const decodeOptionPrice = wire => { const s = new Scale(wire); const p = s.option(readPrice); s.done(); return p; };
const readOffer = s => ({id: Number(s.u64()), owner: s.account(), netuid: s.u16(), side: s.u8() === 0 ? "Buy" : "Sell", amount: s.u64(),
  price: readPrice(s), stakeTo: s.option(x => x.account()), deposit: s.u64(), seq: s.u64()});
export const decodeOffers = wire => { const s = new Scale(wire); const v = s.vec(readOffer, 10000); s.done(); return v; };
/** The chain's reserved total minus the stake it holds: what is left is held for open orders and their deposits. Never below zero. */
export const reservedForOrders = (reserved, stakeHeld) => (reserved > stakeHeld ? reserved - stakeHeld : 0n);
export function decodeNominations(wire) {
  if (!wire) return null;
  const s = new Scale(wire);
  return {targets: s.vec(x => x.account(), 64), submittedIn: s.u32(), suppressed: s.bool()};
}
export function decodePayee(wire) {
  if (!wire) return "Staked";
  const s = new Scale(wire), v = s.u8();
  return ["Staked", "Stash", "Controller", null, "None"][v] ?? {Account: s.account()};
}
export const decodeValidatorPrefs = wire => { const s = new Scale(wire); return {commission: Number(s.compact()) / 1e9, blocked: s.bool()}; };
export const decodeExposure = wire => { if (!wire) return null; const s = new Scale(wire); return {total: s.compact(), own: s.compact(), nominators: s.u32(), pages: s.u32()}; };
export function decodeRewardPoints(wire) {
  if (!wire) return {total: 0, individual: new Map()};
  const s = new Scale(wire);
  const total = s.u32(), individual = new Map(s.vec(x => [x.account(), x.u32()], 10000));
  return {total, individual};
}
/** Subtensor's account identity (IdentitiesV2): name, url, github, image, discord, description, additional. */
export function decodeIdentity(wire) {
  if (!wire) return null;
  try {
    const s = new Scale(wire);
    const [name, url, github, image, discord, description] = [s.text(), s.text(), s.text(), s.text(), s.text(), s.text()];
    return {name: cleanValidatorName(name) ?? "", url, github, image, discord, description};
  } catch { return null; }
}
export function decodeActiveEra(wire) {
  if (!wire) return null;
  const s = new Scale(wire);
  return {index: s.u32(), start: s.option(x => Number(x.u64()))};
}
export function decodeStakeInfo(wire) {
  const s = new Scale(wire);
  return s.vec(x => {
    const hotkey = x.account(), coldkey = x.account(), netuid = Number(x.compact()), stake = x.compact();
    x.compact(); x.compact(); x.compact(); x.compact(); const registered = x.bool();
    return {hotkey, coldkey, netuid, stake, registered};
  }, 10000);
}

// ---- The source ----------------------------------------------------------------------------
export const tickerFrom = tickerOf; // the shared rules (lib/subnet-names.mjs)

export async function createV2({endpoint, genesis = null, indexer = null, indexerTimeoutMs = 8000, eraMs = 24 * 3600e3, blockMs = 3000, marketEveryBlocks = 2, label = "Silt", WebSocketImpl, fetchImpl = globalThis.fetch} = {}) {
  const rpc = new Rpc(endpoint, {WebSocketImpl});
  await rpc.ready;
  const chainGenesis = await rpc.call("chain_getBlockHash", [0]);
  if (genesis && chainGenesis.toLowerCase() !== genesis.toLowerCase()) {
    rpc.close();
    throw new Error("The Silt node answered with a different genesis; siltapp won't show its data.");
  }
  const get = key => rpc.call("state_getStorage", [key]);
  const call = (method, bytes = new Uint8Array()) => rpc.call("state_call", [method, hex(bytes)]);
  const keys = async (prefix, max = 1000) => {
    const out = []; let start = null;
    while (out.length < max) {
      const page = await rpc.call("state_getKeysPaged", [prefix, 500, start]);
      out.push(...page); if (page.length < 500) break; start = page[page.length - 1];
    }
    return out;
  };
  // One request at a time per address: the same page asked for within a few seconds (several parts of a page
  // want the markets) shares one answer instead of fetching again.
  const shared = new Map(); // key → {at, promise}
  const once = (key, ms, make) => {
    const hit = shared.get(key);
    if (hit && Date.now() - hit.at < ms) return hit.promise;
    const promise = make();
    shared.set(key, {at: Date.now(), promise});
    if (shared.size > 200) for (const [k, v] of shared) if (Date.now() - v.at > 60e3) shared.delete(k);
    return promise;
  };
  const fromIndexer = (path) => once("idx:" + path, path.startsWith("/v1/markets") ? 8000 : 2000, () => fetchIndexer(path));
  const fetchIndexer = async (path) => {
    if (!indexer) return null;
    // A stuck indexer must not hold up pages that can draw from the chain: give up after a few seconds
    // (the panel then says it's waiting for the indexer).
    try { const r = await fetchImpl(indexer.replace(/\/$/, "") + path, {signal: AbortSignal.timeout(indexerTimeoutMs)}); return r.ok ? await r.json() : null; } catch { return null; }
  };

  // Heads.
  let head = {best: 0, finalized: 0, time: Date.now()};
  const headListeners = new Set();
  const blockListeners = new Set(); // refreshers run once per new best block
  rpc.subscribe("chain_subscribeNewHeads", [], "chain_unsubscribeNewHeads", h => {
    head = {...head, best: parseInt(h.number, 16), time: Date.now()};
    for (const cb of headListeners) cb({...head});
    for (const cb of blockListeners) cb(head.best);
  });
  rpc.subscribe("chain_subscribeFinalizedHeads", [], "chain_unsubscribeFinalizedHeads", h => {
    head = {...head, finalized: parseInt(h.number, 16), finalizedAt: Date.now()};
    for (const cb of headListeners) cb({...head});
  });
  const everyBlock = fn => { blockListeners.add(fn); return () => blockListeners.delete(fn); };

  // Order book.
  const book = async (netuid, depth = 50) => ({netuid, block: head.best, ...decodeBook(await call("OrderBookRuntimeApi_book", enc.concat(enc.u16(netuid), enc.u32(depth))))});
  const lastPrice = async netuid => decodeOptionPrice(await call("OrderBookRuntimeApi_last_price", enc.u16(netuid)));
  const offersOf = async address => (await decodeOffers(await call("OrderBookRuntimeApi_offers_of", enc.account(address))))
    .map(o => ({id: o.id, netuid: o.netuid, side: o.side, amount: o.amount, price: o.price, deposit: o.deposit, stakeTo: o.stakeTo}));
  const latest = (fn, cb) => { let busy = false, again = false; const run = async () => { if (busy) { again = true; return; } busy = true; try { cb(await fn()); } catch { /* next block retries */ } busy = false; if (again) { again = false; run(); } }; return run; };

  // Subnets. Until the runtime has a ticker call, a subnet's ticker is `ticker=XXXX` in its identity's
  // `additional` field (silt-testnet TESTNET.md). SILT is reserved and never shown as a subnet's ticker.
  const netuids = async () => (await keys(storageKey("SubtensorModule", "NetworksAdded"))).map(k => new Scale("0x" + k.slice(-4)).u16()).filter(n => n > 0).sort((a, b) => a - b);
  async function subnetInfo(netuid) {
    const k = [[identity, enc.u16(netuid)]];
    const [sym, owner, at, out, ident, emit] = await Promise.all([
      get(storageKey("SubtensorModule", "TokenSymbol", ...k)), get(storageKey("SubtensorModule", "SubnetOwner", ...k)),
      get(storageKey("SubtensorModule", "NetworkRegisteredAt", ...k)), get(storageKey("SubtensorModule", "SubnetAlphaOut", ...k)),
      get(storageKey("SubtensorModule", "SubnetIdentitiesV3", [blake2_128Concat, enc.u16(netuid)])),
      get(storageKey("SubtensorModule", "SubnetAlphaOutEmission", ...k))]);
    // SubnetAlphaOut counts alpha the subnet burned; nobody holds that, so it is not supply (W7 BA-1).
    const burned = BigInt((await reader.readMany([["AlphaAssets", "AlphaBurned", enc.u16(netuid)]]).catch(() => [0n]))[0] ?? 0n);
    const supplyOut = out ? new Scale(out).u64() : 0n;
    let name = "", about = "", ticker = null, rawName = "", links = {github: "", contact: "", url: "", discord: ""}, logoUrl = "", additional = "";
    if (ident) { try { const s = new Scale(ident); rawName = name = s.text(); links = {github: s.text(), contact: s.text(), url: s.text(), discord: s.text()}; about = s.text(); logoUrl = s.text(); additional = s.text(); ticker = tickerFrom(additional); } catch { /* identity layout differs: keep what was read */ } }
    name = cleanSubnetName(name) ?? "";
    // The subnet's own identity (what its owner set): links, logo address (never loaded from the browser: the indexer's logo cache serves it), and the raw fields an edit sends back.
    const identityOut = {...links, logoUrl, hasLogo: !!logoUrl, rawName, additional};
    return {netuid, glyph: subnetLetter({ticker, name, netuid}), ticker, name, about, identity: identityOut,
      owner: owner ? new Scale(owner).account() : null, registeredAt: at ? Number(new Scale(at).u64()) : null,
      supply: supplyOut > burned ? supplyOut - burned : 0n, emissionPerDay: emit ? new Scale(emit).u64() * BigInt(Math.round(86_400_000 / blockMs)) : null, tickerHistory: []};
  }
  const marketList = () => once("marketList", 5000, marketListNow);
  async function marketListNow() {
    const ns = await netuids();
    const stats = (await fromIndexer("/v1/markets")) ?? {};
    return dropSharedTickers(await Promise.all(ns.map(async netuid => {
      const [info, b, last] = await Promise.all([subnetInfo(netuid), book(netuid, 60), lastPrice(netuid)]);
      const st = stats[netuid] ?? {};
      return {netuid, ticker: info.ticker, name: info.name, glyph: info.glyph, last, supply: info.supply, registeredAt: info.registeredAt,
        bid: b.bids[0]?.price ?? null, ask: b.asks[0]?.price ?? null, spread: spread(b), depth: depthWithin(b, 0.02),
        cap: last ? siltFor(info.supply, last) : null, hasLogo: info.identity.hasLogo,
        change24h: st.change24h ?? null, volume24h: st.volume24h !== undefined ? BigInt(st.volume24h) : null,
        high24h: st.high24h ?? null, low24h: st.low24h ?? null, trades24h: st.trades24h ?? null};
    })));
  }

  // Staking.
  const acc = a => enc.account(a);
  const identities = new Map(); // address → {at, value}; identities change rarely
  async function identityOf(address) {
    const hit = identities.get(address);
    if (hit && Date.now() - hit.at < 300e3) return hit.value;
    const value = decodeIdentity(await get(storageKey("SubtensorModule", "IdentitiesV2", [blake2_128Concat, acc(address)])).catch(() => null));
    identities.set(address, {at: Date.now(), value});
    return value;
  }
  // Addresses (ADDRESS-WORDING.md): does the chain know an account, is it a v1 account, and its
  // silt_ form. Known (ADDRESS-RULE-DEC17.md) = a post-quantum key record (HashedAccounts.MlDsaAccounts), or any transaction sent (nonce > 0), or any balance (free + reserved > 0). A failed
  // lookup counts as unknown, never known. Batched: one state_queryStorageAt for many accounts.
  const addrCache = new Map(); // address → {at, value}
  async function addressInfo(list) {
    const out = new Map(), need = [];
    for (const a of new Set(list)) { const hit = addrCache.get(a); if (hit && Date.now() - hit.at < (hit.value.known ? 600e3 : 60e3)) out.set(a, hit.value); else need.push(a); }
    for (let i = 0; i < need.length; i += 60) {
      const part = need.slice(i, i + 60), ks = [];
      for (const a of part) { const k = acc(a);
        ks.push(storageKey("HashedAccounts", "MlDsaAccounts", [blake2_128Concat, k]), storageKey("System", "Account", [blake2_128Concat, k])); }
      let values = null;
      try {
        const [set] = await rpc.call("state_queryStorageAt", [ks]);
        values = new Map(set.changes.map(([k, v]) => [k, v]));
      } catch { values = null; }
      part.forEach((a, j) => {
        let value = {known: false, v1: false, silt: null};
        if (values) {
          const ml = values.get(ks[2 * j]), sys = values.get(ks[2 * j + 1]);
          const acctInfo = sys ? (() => { try { return decodeAccountInfo(sys); } catch { return null; } })() : null;
          const used = !!acctInfo && (acctInfo.nonce > 0 || acctInfo.free + acctInfo.reserved > 0n); // seen = has sent, holds a balance, or has a key record
          if (ml) { const d = unhex(ml).subarray(0, 66); value = {known: true, v1: d[1] === 11, silt: d[1] === 11 ? null : siltFromDescriptor(d)}; }
          // A classical hashed record can't spend on Silt: it doesn't make the account known (W7 SA-H1).
          else if (used) value = {known: true, v1: false, silt: null};
          addrCache.set(a, {at: Date.now(), value});
        }
        out.set(a, value);
      });
    }
    return out;
  }
  // One validator in depth: who nominates it, its points over recent eras, rewards it paid out.
  async function validatorView(stash) {
    const info = await stakingInfo();
    const v = info.validators.find(x => x.stash === stash);
    if (!v) return null;
    const nomKeys = await keys(storageKey("Staking", "Nominators"), 5000);
    const changes = nomKeys.length ? (await rpc.call("state_queryStorageAt", [nomKeys]))[0]?.changes ?? [] : [];
    const nominators = changes.map(([k, w]) => ({who: new Scale("0x" + k.slice(-64)).account(), n: decodeNominations(w)}))
      .filter(x => x.n?.targets.includes(stash)).map(x => x.who);
    const stakes = await Promise.all(nominators.map(async who => {
      const l = decodeLedger(await get(storageKey("Staking", "Ledger", [blake2_128Concat, acc(who)])));
      return {who, bonded: l?.active ?? 0n};
    }));
    stakes.sort((a, b) => (b.bonded > a.bonded ? 1 : b.bonded < a.bonded ? -1 : 0));
    const eras = Array.from({length: Math.min(14, info.era.index + 1)}, (_, k) => info.era.index - k);
    const history = await Promise.all(eras.map(async e => {
      const pts = decodeRewardPoints(await get(storageKey("Staking", "ErasRewardPoints", [twox64Concat, enc.u32(e)])));
      return {era: e, points: pts.individual.get(stash) ?? 0, total: pts.total};
    }));
    const rewards = await fromIndexer("/v1/rewards/" + stash);
    return {...v, era: info.era, totalStaked: info.totalStaked, rewardPerDay: info.rewardPerDay, nominatorStakes: stakes, history,
      rewards: rewards ? rewards.map(r => ({...r, reward: BigInt(r.reward)})) : null};
  }
  async function stakingInfo() {
    const active = decodeActiveEra(await get(storageKey("Staking", "ActiveEra")));
    const eraIdx = active?.index ?? 0;
    const eraKey = [twox64Concat, enc.u32(eraIdx)];
    const [vkeys, count, pts, minBond, minNomBond] = await Promise.all([
      keys(storageKey("Staking", "Validators")), get(storageKey("Staking", "ValidatorCount")),
      get(storageKey("Staking", "ErasRewardPoints", eraKey)), get(storageKey("Staking", "MinValidatorBond")), get(storageKey("Staking", "MinNominatorBond"))]);
    const points = decodeRewardPoints(pts);
    const validators = await Promise.all(vkeys.map(async k => {
      const stash = new Scale("0x" + k.slice(-64)).account();
      const [prefs, expo, ctrl] = await Promise.all([get(k), get(storageKey("Staking", "ErasStakersOverview", eraKey, [twox64Concat, acc(stash)])),
        get(storageKey("Staking", "Bonded", [twox64Concat, acc(stash)]))]);
      const exposure = decodeExposure(expo);
      const ledger = ctrl ? decodeLedger(await get(storageKey("Staking", "Ledger", [blake2_128Concat, unhex(ctrl)]))) : null;
      const p = decodeValidatorPrefs(prefs);
      const ident = await identityOf(stash);
      return {stash, name: ident?.name ?? "", identity: ident, commission: p.commission, blocked: p.blocked, selfStake: exposure?.own ?? ledger?.active ?? 0n,
        backing: exposure?.total ?? ledger?.active ?? 0n, nominators: exposure?.nominators ?? 0, points: points.individual.get(stash) ?? 0, active: !!exposure};
    }));
    validators.sort((a, b) => Number(b.active) - Number(a.active) || (b.backing > a.backing ? 1 : -1));
    return {era: {index: eraIdx, startMs: active?.start ?? null, lengthMs: eraMs},
      totalStaked: validators.filter(v => v.active).reduce((s, v) => s + v.backing, 0n),
      rewardPerEra: PER_BLOCK * BigInt(Math.round(eraMs / blockMs)),
      rewardPerDay: PER_BLOCK * BigInt(Math.round(86_400_000 / blockMs)),
      validators, validatorCount: count ? new Scale(count).u32() : 1, maxNominations: 16,
      minValidatorBond: minBond ? new Scale(minBond).u64() : null, minNominatorBond: minNomBond ? new Scale(minNomBond).u64() : null};
  }

  // Accounts.
  const accountKeys = address => {
    const a = acc(address);
    return {account: storageKey("System", "Account", [blake2_128Concat, a]), bonded: storageKey("Staking", "Bonded", [twox64Concat, a]),
      ledger: storageKey("Staking", "Ledger", [blake2_128Concat, a]), nominators: storageKey("Staking", "Nominators", [twox64Concat, a]),
      payee: storageKey("Staking", "Payee", [twox64Concat, a])};
  };
  async function accountView(address) {
    const k = accountKeys(address), a = acc(address);
    const [info, ledger, noms, payee, stakeInfo, offers, ns] = await Promise.all([
      get(k.account), get(k.ledger), get(k.nominators), get(k.payee),
      call("StakeInfoRuntimeApi_get_stake_info_for_coldkey", a).catch(() => null), offersOf(address), netuids()]);
    const bal = decodeAccountInfo(info);
    const free = await Promise.all(ns.map(async n => [n, (await get(storageKey("SubtensorModule", "FreeAlpha", [blake2_128Concat, a], [identity, enc.u16(n)])))]));
    const alpha = new Map();
    for (const [n, w] of free) if (w) alpha.set(n, {netuid: n, free: new Scale(w).u64(), staked: 0n, stakes: []});
    for (const s of stakeInfo ? decodeStakeInfo(stakeInfo) : []) {
      if (!alpha.has(s.netuid)) alpha.set(s.netuid, {netuid: s.netuid, free: 0n, staked: 0n, stakes: []});
      const x = alpha.get(s.netuid); x.staked += s.stake; x.stakes.push({hotkey: s.hotkey, amount: s.stake});
    }
    for (const x of alpha.values()) x.inOrders = offers.filter(o => o.netuid === x.netuid && o.side === "Sell").reduce((t, o) => t + o.amount, 0n);
    const l = decodeLedger(ledger), n = decodeNominations(noms);
    // The chain's "reserved" figure includes the stake itself (staking is a hold), which the account view shows as Staked.
    // Reserved here is what is left: the money held for open orders and their deposits. (Never below zero.)
    const ordersReserved = reservedForOrders(bal.reserved, l?.total ?? 0n);
    const rewards = await fromIndexer("/v1/rewards/" + address);
    const unpaid = await unpaidRounds(address, a, [...new Set([...(n?.targets ?? []), ...(rewards ?? []).map(r => r.validator)])]);
    const rewardRows = rewards || unpaid?.length ? [...(rewards ?? []).map(r => ({...r, stake: r.stake == null ? null : BigInt(r.stake), reward: BigInt(r.reward)})),
      ...(unpaid ?? []).map(u => ({era: u.era, validator: u.validator, reward: null, stake: null, claimed: false, block: null}))] : null;
    return {address, stakeUnread: stakeInfo === null, nonce: bal.nonce, free: bal.free, reserved: ordersReserved, held: bal.reserved, frozen: bal.frozen,
      alpha: [...alpha.values()].filter(x => x.free || x.staked || x.inOrders), offers,
      staking: {bonded: l?.active ?? 0n, unlocking: l?.unlocking ?? [], nominations: n?.targets ?? [], nominatedIn: n?.submittedIn ?? null, payee: decodePayee(payee),
        rewards: rewardRows, unpaidKnown: unpaid !== null}};
  }

  // Reward rounds still waiting for a payout, from chain state (null if the chain can't be read right now).
  const queryMany = async ks => {
    const seen = new Map();
    for (let i = 0; i < ks.length; i += 200) for (const [k, w] of (await rpc.call("state_queryStorageAt", [ks.slice(i, i + 200)]))[0]?.changes ?? []) seen.set(k, w);
    return ks.map(k => seen.get(k) ?? null);
  };
  async function unpaidRounds(address, accountBytes, targets) {
    if (!targets.length) return [];
    try {
      const active = decodeActiveEra(await get(storageKey("Staking", "ActiveEra")));
      if (!active) return null;
      const curW = await get(storageKey("Staking", "CurrentEra")); // stored as a plain u32 (checked on testnet)
      const currentEra = curW ? new Scale(curW).u32() : null;
      const e = n => [twox64Concat, enc.u32(n)], v = x => [twox64Concat, acc(x)];
      return await findUnpaid({accountHex: hex(accountBytes).slice(2), targets, activeEra: Number(active.index), currentEra, self: address, read: {
        overviews: async pairs => (await queryMany(pairs.map(([era, x]) => storageKey("Staking", "ErasStakersOverview", e(era), v(x))))).map(w => decodeExposure(w)?.pages ?? null),
        claimed: async pairs => (await queryMany(pairs.map(([era, x]) => storageKey("Staking", "ClaimedRewards", e(era), v(x))))).map(w => { if (!w) return []; const s = new Scale(w); return s.vec(y => y.u32(), 4096); }),
        pages: async triples => queryMany(triples.map(([era, x, pg]) => storageKey("Staking", "ErasStakersPaged", e(era), v(x), [twox64Concat, enc.u32(pg)]))) .then(ws => ws.map(w => w ?? null))}});
    } catch { return null; }
  }

  const activityOf = async address => {
    const rows = await fromIndexer("/v1/activity/" + address);
    return rows ? rows.map(r => ({...r, fee: r.fee == null ? null : BigInt(r.fee), status: r.failed ? "failed" : r.block <= head.finalized ? "final" : "in-block"})) : null;
  };

  // Fee ceiling for a wallet-API call: the chain's own figure (TransactionPaymentCallApi), which is
  // what's charged up front; the part of the weight a call doesn't use is refunded after it runs.
  // Metadata is read once (and again if the runtime is upgraded); answers are kept for a minute.
  let registry = null; const fees = new Map();
  const getRegistry = () => (registry ??= rpc.call("state_getMetadata").then(readRegistry));
  // Reads of the chain's own storage for what taostats shows (registration costs, neurons, settings,
  // emission, holders); answers are kept for a short while, as these are not cheap.
  const reader = createReader({rpc, registry: getRegistry, call});
  const memo = (ms, fn) => { const hits = new Map(); return (...args) => { const k = JSON.stringify(args), h = hits.get(k); if (h && Date.now() - h.at < ms) return h.value;
    const value = fn(...args); hits.set(k, {at: Date.now(), value}); value.catch(() => hits.delete(k)); return value; }; };
  const SIGNED_EXTRA = 5_400; // ML-DSA-65 signature, key and extensions: length barely moves the fee
  // The ML-DSA-65 signature check is charged by a transaction extension that query_call_info leaves
  // out (about 252,831 grains on spec 500). Same allowance as Silt Wallet (MLDSA_VERIFY_FEE_ALLOWANCE),
  // so both show the same "up to".
  const MLDSA_VERIFY_FEE_ALLOWANCE = 300_000n;
  const feeCeiling = async c => {
    const key = JSON.stringify(c), hit = fees.get(key);
    if (hit && Date.now() - hit.at < 60e3) return hit.fee;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const bytes = encodeCall(await getRegistry(), c);
        const s = new Scale(await call("TransactionPaymentCallApi_query_call_info", enc.concat(bytes, enc.u32(bytes.length + SIGNED_EXTRA))));
        s.compact(); s.compact(); s.u8();
        const fee = s.u64() + MLDSA_VERIFY_FEE_ALLOWANCE;
        fees.set(key, {fee, at: Date.now()});
        return fee;
      } catch { registry = null; }
    }
    return null;
  };

  // ---- Explorer: blocks and transactions, decoded with each block's own runtime ----------------
  const rpcFn = (m, p) => rpc.call(m, p);
  const registryAt = registryCache(rpcFn);
  const blockCache = new Map(); // hash → explained block (final or not; keyed by hash, so safe)
  const explorerBlock = async id => {
    let hash = id;
    if (typeof id === "number") { hash = await rpc.call("chain_getBlockHash", [id]); if (!hash) return null; }
    if (blockCache.has(hash)) return blockCache.get(hash);
    let b;
    try { b = await readBlock(rpcFn, hash, registryAt); } catch (e) { if (/No block/.test(e.message)) return null; throw e; }
    const out = explainBlock(b, e => describeError(b.reg, e));
    blockCache.set(hash, out); if (blockCache.size > 200) blockCache.delete(blockCache.keys().next().value);
    return out;
  };
  // The newest blocks (best chain), newest first; finality comes from head.
  const recentBlocks = async (n = 20) => {
    const best = head.best || parseInt((await rpc.call("chain_getHeader")).number, 16);
    const heights = Array.from({length: Math.min(n, best + 1)}, (_, k) => best - k);
    return (await Promise.all(heights.map(h => explorerBlock(h).catch(() => null)))).filter(Boolean);
  };
  const totalIssuance = async () => { const w = await rpc.call("state_getStorage", [storageKey("Balances", "TotalIssuance")]); if (!w) return null; const s = new Scale(w); return s.rest >= 16 ? s.u128() : s.u64(); };

  // The mainnet height of this chain's block 0 (SubtensorModule.SiltHeightOffset): 400,000 on Silt mainnet, so the chain's
  // first produced block (its block 1) is #400,001 and its genesis (block 0) is never shown as a second #400,000.
  // 0 where the chain keeps its own numbering (the testnet). Read once; an item the runtime lacks counts as 0.
  const heightOffset = await reader.readMany([["SubtensorModule", "SiltHeightOffset"]]).then(v => { const n = Number(v?.[0] ?? 0); return Number.isSafeInteger(n) && n > 0 ? n : 0; }).catch(() => 0);

  return {
    kind: "v2", label, genesis: chainGenesis, indexer: !!indexer, blockMs, feeCeiling, heightOffset,
    // Where the indexer serves a subnet's logo from (its own checked cache); null without an indexer. The page never loads a subnet owner's address itself.
    logoUrl: netuid => (indexer ? indexer.replace(/\/$/, "") + "/v1/subnet-logo/" + netuid : null),
    head: () => ({...head}),
    onHead: cb => { headListeners.add(cb); if (head.best) queueMicrotask(() => cb({...head})); return () => headListeners.delete(cb); },
    markets: marketList,
    onMarkets: cb => { const run = latest(marketList, cb); run(); let n = 0; return everyBlock(() => { if (++n % marketEveryBlocks === 0) run(); }); },
    book,
    onBook: (netuid, cb) => { const run = latest(() => book(netuid), cb); run(); return everyBlock(run); },
    trades: async (netuid, limit = 50) => (await fromIndexer(`/v1/trades/${netuid}?limit=${limit}`))?.map(t => ({...t, alpha: BigInt(t.alpha), silt: BigInt(t.silt)})) ?? null,
    onTrades: (netuid, cb) => { if (!indexer) { queueMicrotask(() => cb(null)); return () => {}; }
      const run = latest(async () => (await fromIndexer(`/v1/trades/${netuid}?limit=50`))?.map(t => ({...t, alpha: BigInt(t.alpha), silt: BigInt(t.silt)})) ?? null, cb); run(); return everyBlock(run); },
    candles: async (netuid, interval = 3600) => fromIndexer(`/v1/candles/${netuid}?interval=${interval}`),
    subnets: async () => { const ns = await netuids(); return dropSharedTickers(await Promise.all(ns.map(async n => ({...await subnetInfo(n), last: await lastPrice(n)})))); },
    registration: async () => {
      const burn = new Scale(await call("SubnetRegistrationRuntimeApi_get_network_registration_cost")).u64();
      const ns = await netuids();
      const schedule = await reader.registrationSchedule().catch(() => null);
      return {burn, nextNetuid: (ns[ns.length - 1] ?? 0) + 1, decaysToOneIn: null, schedule: schedule && {...schedule, block: head.best, blockMs}};
    },
    neuronCosts: memo(60e3, async () => reader.neuronCosts(await netuids())),
    subnetDetail: memo(15e3, netuid => reader.subnetDetail(netuid, head.best)),
    alphaHolders: memo(300e3, () => reader.alphaHolders()),
    validatorYields: memo(60e3, async () => reader.validatorYields(await netuids())),
    // Changes to a subnet's emission split and on/off switch, from the indexer (null without one).
    // Daily transactions / active accounts and hourly supply + staked samples, from the indexer (null without one).
    networkSeries: async (days = 90) => { const r = await fromIndexer("/v1/network?days=" + days); return r ? {days: r.days, snapshots: r.snapshots.map(x => ({...x, issuance: BigInt(x.issuance), staked: BigInt(x.staked)}))} : null; },
    emissionHistory: async netuid => (await fromIndexer(`/v1/subnet/${netuid}/changes`))?.changes ?? null,
    staking: stakingInfo,
    // The active round and the chain's CurrentEra (one ahead of it once the next round's line-up is set, the last 4 hours of a round), both read
    // at ONE block (`at`, the hash a transaction was included in; best state if none), so a round boundary can't fall between the two reads.
    rounds: async (at) => {
      const at_ = at ? [at] : [];
      const [aw, cw] = await Promise.all([rpc.call("state_getStorage", [storageKey("Staking", "ActiveEra"), ...at_]), rpc.call("state_getStorage", [storageKey("Staking", "CurrentEra"), ...at_])]);
      const active = decodeActiveEra(aw);
      if (!active || !cw) return null;
      return {era: {index: Number(active.index), startMs: active.start ?? null, lengthMs: eraMs}, current: new Scale(cw).u32()};
    },
    validator: validatorView,
    identity: identityOf, addressInfo,
    // Every account that holds SILT, largest first, from the indexer's own list (null if the indexer isn't answering). Amounts come back as bigint grains.
    // The role icons for one account (what the chain says it is), or null. From the indexer's accounts snapshot.
    // Whether the subnet's owner lets stake change hands (SubtensorModule.TransferToggle, a bool that defaults to on). Only an explicit 0x00 is off;
    // null when the read fails, so the page never says "off" for a failed read.
    stakeTransfersOn: async netuid => { try { const w = await get(storageKey("SubtensorModule", "TransferToggle", [identity, enc.u16(netuid)])); return w !== "0x00"; } catch { return null; } },
    // A hotkey's registrations and what it earns on each subnet (the wallet's Subnet tools → Hotkeys, same maths: lib/hotkey-earnings.mjs).
    // Reads only. null if the chain can't be read. The page adds the SILT value from each market's last price.
    hotkeyEarnings: async hotkey => {
      try {
        const h = acc(hotkey), ns = await netuids(), S = "SubtensorModule";
        const uids = await Promise.all(ns.map(n => get(storageKey(S, "Uids", [identity, enc.u16(n)], [blake2_128Concat, h]))));
        const owner = await get(storageKey(S, "Owner", [blake2_128Concat, h]));
        const regs = await Promise.all(ns.map((n, i) => [n, uids[i]]).filter(([, w]) => w).map(async ([n, w]) => {
          const k = [identity, enc.u16(n)], vec = async (item, read) => { const v = await get(storageKey(S, item, k)); return v ? new Scale(v).vec(read, 65_536) : []; };
          const [permits, incentives, dividends, emissions, tempo, staked] = await Promise.all([vec("ValidatorPermit", x => x.bool()), vec("Incentive", x => x.u16()), vec("Dividends", x => x.u16()), vec("Emission", x => x.u64()),
            get(storageKey(S, "Tempo", k)), get(storageKey(S, "TotalHotkeyAlpha", [blake2_128Concat, h], [identity, enc.u16(n)]))]);
          return {...earningsOf({netuid: n, uid: new Scale(w).u16(), permits, incentives, dividends, emissions, tempo: tempo ? new Scale(tempo).u16() : 0}), staked: staked ? new Scale(staked).u64() : 0n};
        }));
        return {hotkey, owner: owner ? new Scale(owner).account() : null, subnets: regs.sort((x, y) => x.netuid - y.netuid)};
      } catch { return null; }
    },
    // The hotkeys an account owns (SubtensorModule.OwnedHotkeys), each with its registrations and earnings. null if it can't be read.
    myHotkeys: async function (address) {
      try {
        const w = await get(storageKey("SubtensorModule", "OwnedHotkeys", [blake2_128Concat, acc(address)]));
        const keys = w ? new Scale(w).vec(x => x.account(), 4096) : [];
        const rows = await Promise.all(keys.map(k => this.hotkeyEarnings(k)));
        return rows.some(r => r === null) ? null : rows;
      } catch { return null; }
    },
    // The first block the indexer holds (1 = the whole chain). A node that keeps only recent state is indexed from a later block, and the pages say so. null if unknown.
    indexerFrom: async () => { const j = await fromIndexer("/v1/status"); return j && Number.isFinite(Number(j.from)) ? Number(j.from) : null; },
    accountRoles: async address => { const j = await fromIndexer("/v1/accounts?address=" + encodeURIComponent(address)); return j && j.row ? j.row.roles : null; },
    accounts: async (page = 1) => {
      const j = await fromIndexer("/v1/accounts?page=" + page);
      if (!j || !Array.isArray(j.rows)) return null;
      const big = r => ({...r, total: BigInt(r.total), free: BigInt(r.free), staked: BigInt(r.staked), unlocking: BigInt(r.unlocking), reserved: BigInt(r.reserved)});
      return {...j, issuance: BigInt(j.issuance), rows: j.rows.map(big)};
    },
    account: accountView,
    onAccount: (address, cb) => {
      // Balances and staking push on change; offers can fill on anyone's trade, so also re-read
      // each block while the account has open offers.
      let hasOffers = false, stopped = false;
      // A read that was already under way when the caller stopped listening (an account switch) must not be delivered.
      const run = latest(() => accountView(address), v => { if (stopped) return; hasOffers = v.offers.length > 0; cb(v); });
      const unsubStorage = rpc.subscribe("state_subscribeStorage", [Object.values(accountKeys(address))], "state_unsubscribeStorage", () => run());
      const unsubBlock = everyBlock(() => { if (hasOffers) run(); });
      return () => { stopped = true; unsubStorage(); unsubBlock(); };
    },
    offersOf,
    activity: activityOf,
    block: explorerBlock,
    blocks: recentBlocks,
    onBlocks: (cb, n = 20) => { const run = latest(() => recentBlocks(n), cb); run(); return everyBlock(run); },
    tx: async hash => fromIndexer("/v1/tx/" + hash),
    totalIssuance,
    close: () => rpc.close(),
  };
}
