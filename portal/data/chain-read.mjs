// What taostats shows beyond the market, read from the chain's own storage: registration costs,
// a subnet's neurons / settings / emission split, alpha holders.
// Storage keys and value types come from the runtime metadata (lib/meta.mjs `storage`), so a
// runtime that renames or drops an item makes that value `undefined` rather than breaking the page.
import {decodeValue} from "../lib/meta.mjs";
import {intConstant} from "../lib/meta.mjs";
import {Scale, storageKey, enc, blake2_128Concat, twox64Concat, identity, hex, unhex} from "../lib/scale.mjs";

const HASHER = {2: blake2_128Concat, 5: twox64Concat, 6: identity};
const ST = "SubtensorModule";
const MAX_U64 = 18446744073709551615n;
export const NETWORK_BURN_FLOOR = 1_000_000_000n; // 1 SILT, pallets/subtensor lib.rs

/**
 * The SILT burned to register a subnet at `block`, as the runtime computes it (coinbase/root.rs):
 * max(2 × paid − paid × elapsed ÷ interval, floor), where paid is the last registration's burn.
 * It starts at twice that price and falls a little every block until it reaches the floor.
 */
export function networkCostAt({paid, lastBlock, interval, floor = NETWORK_BURN_FLOOR}, block) {
  if (!lastBlock) return floor;
  const elapsed = BigInt(Math.max(0, block - lastBlock)), span = BigInt(interval);
  const decay = span === 0n ? (elapsed === 0n ? 0n : 1n << 128n) : paid * elapsed / span;
  const cost = paid * 2n - decay;
  return cost < floor ? floor : cost;
}
/** Blocks from `block` until the subnet registration cost reaches the floor (0 when it already has). */
export function blocksToFloor(s, block) {
  if (!s.lastBlock || s.paid === 0n || networkCostAt(s, block) <= s.floor) return 0;
  const need = (s.paid * 2n - s.floor) * BigInt(s.interval), e = (need + s.paid - 1n) / s.paid; // ceil
  return Math.max(0, s.lastBlock + Number(e) - block);
}
/** A u64 share of u64::MAX as a percentage with two decimals. */
export const pctOfMax = v => Number(BigInt(v) * 10000n / MAX_U64) / 100;
const perU16 = v => Number(v) / 65535;

export function createReader({rpc, registry, call}) {
  async function plan(reqs) {
    const r = await registry();
    return reqs.map(([pallet, item, ...parts]) => {
      const e = r.storage[pallet]?.[item];
      if (!e || parts.length !== e.hashers.length || e.hashers.some(h => !HASHER[h])) return {missing: true};
      return {e, types: r.types, key: storageKey(pallet, item, ...parts.map((p, i) => [HASHER[e.hashers[i]], p]))};
    });
  }
  const decode = (p, wire) => p.missing ? undefined : wire ? decodeValue(p.types, p.e.value, new Scale(wire))
    : p.e.optional ? null : decodeValue(p.types, p.e.value, new Scale(p.e.def));
  /** Raw values of many storage keys, 100 to a request, a few requests at a time. */
  async function rawMany(keys, chunk = 100) {
    const found = new Map(), unique = [...new Set(keys)], jobs = [];
    for (let i = 0; i < unique.length; i += chunk) jobs.push(unique.slice(i, i + chunk));
    for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(async part => {
      const res = await rpc.call("state_queryStorageAt", [part]);
      for (const [k, v] of res?.[0]?.changes ?? []) found.set(k, v);
    }));
    return found;
  }
  /** Decoded values of [[pallet, item, ...keyBytes], …] in order; `undefined` if the runtime lacks the item. */
  async function readMany(reqs) {
    const ps = await plan(reqs), found = await rawMany(ps.filter(p => !p.missing).map(p => p.key));
    return ps.map(p => decode(p, p.missing ? null : found.get(p.key) ?? null));
  }
  const read = async (pallet, item, ...parts) => (await readMany([[pallet, item, ...parts]]))[0];
  async function keysPaged(prefix, max = 20000) {
    const out = []; let start = prefix;
    while (out.length < max) {
      const page = await rpc.call("state_getKeysPaged", [prefix, 1000, start]);
      out.push(...page); if (page.length < 1000) break; start = page[page.length - 1];
    }
    return out;
  }
  const tail = (key, n = 32) => key.slice(key.length - n * 2);

  // ---- Registration ----------------------------------------------------------------------------
  async function registrationSchedule() {
    // rc11 names (exact): floor = storage NetworkBurnFloor (set per chain: testnet 0.01 SILT, mainnet 1 SILT); decay =
    // constant NetworkBurnDecayInterval; spacing = constant NetworkRegistrationCooldown; next block = the runtime call below.
    // A runtime without them (rc10) keeps its own rules: the old storage interval and a 1 SILT floor, with no spacing.
    const reg = await registry(), hasFloor = !!reg.storage?.[ST]?.NetworkBurnFloor;
    const [paid, last, stored, floorRead] = await readMany([[ST, "NetworkLastBurnCost"], [ST, "LastRateLimitedBlock", Uint8Array.of(2)], [ST, "NetworkBurnDecayInterval"], ...(hasFloor ? [[ST, "NetworkBurnFloor"]] : [])]);
    const interval = intConstant(reg, ST, "NetworkBurnDecayInterval") ?? Number(stored ?? 0), spacing = intConstant(reg, ST, "NetworkRegistrationCooldown") ?? 0;
    let nextAllowed = null;
    if (spacing) { try { const r = await rpc.call("subnetInfo_getNextRegistrationBlock", []); if (Number.isFinite(Number(r))) nextAllowed = Number(r); } catch { /* fall back to last registration + spacing */ } }
    return {paid: BigInt(paid ?? 0), lastBlock: Number(last ?? 0), interval, floor: hasFloor && floorRead != null ? BigInt(floorRead) : NETWORK_BURN_FLOOR, spacing, nextAllowed};
  }
  /** What it costs to register a miner or validator on each subnet (the subnet's burn and its limits). */
  async function neuronCosts(netuids) {
    const reqs = netuids.flatMap(n => [[ST, "Burn", enc.u16(n)], [ST, "MinBurn", enc.u16(n)], [ST, "MaxBurn", enc.u16(n)], [ST, "NetworkRegistrationAllowed", enc.u16(n)]]);
    const v = await readMany(reqs), out = new Map();
    netuids.forEach((n, i) => out.set(n, {burn: BigInt(v[4 * i] ?? 0), min: v[4 * i + 1] == null ? null : BigInt(v[4 * i + 1]), max: v[4 * i + 2] == null ? null : BigInt(v[4 * i + 2]), open: v[4 * i + 3] ?? true}));
    return out;
  }

  // ---- One subnet in depth ---------------------------------------------------------------------
  const PER = ["Tempo", "MaxAllowedUids", "ImmunityPeriod", "CommitRevealWeightsEnabled", "WeightsSetRateLimit", "Kappa", "ActivityCutoff", "MinAllowedWeights", "MaxWeightsLimit",
    "Burn", "MinBurn", "MaxBurn", "BurnHalfLife", "BurnIncreaseMult", "SubnetEmissionEnabled", "OwnerCutEnabled", "SubnetEmissionWeights", "LastEpochBlock",
    "PendingValidatorEmission", "PendingOwnerCut", "SubnetworkN", "SubnetOwnerHotkey", "MinNonImmuneUids"];
  const VEC = ["Incentive", "Dividends", "Emission", "Consensus", "ValidatorTrust", "ValidatorPermit", "LastUpdate", "Active"];
  const readStakeInfo = x => { const hotkey = x.account(), coldkey = x.account(), netuid = Number(x.compact()), stake = x.compact(); x.compact(); x.compact(); x.compact(); x.compact(); return {hotkey, coldkey, netuid, stake, registered: x.bool()}; };

  async function subnetDetail(netuid, head) {
    const n = enc.u16(netuid);
    const vals = await readMany([...PER.map(i => [ST, i, n]), ...VEC.map(i => [ST, i, n]), [ST, "SubnetOwnerCut"]]);
    const P = Object.fromEntries(PER.map((k, i) => [k, vals[i]])), V = Object.fromEntries(VEC.map((k, i) => [k, vals[PER.length + i] ?? []])), ownerCut = vals[vals.length - 1];
    const count = Number(P.SubnetworkN ?? 0);
    const keys = await readMany(Array.from({length: count}, (_, uid) => [ST, "Keys", n, enc.u16(uid)]));
    const hotkeys = keys.map(k => k);
    // Per-hotkey reads: stake and owner for everyone; take, child take and child keys for validators.
    const permit = uid => !!V.ValidatorPermit[uid];
    const reqs = [];
    hotkeys.forEach(h => { const b = enc.account(h); reqs.push([ST, "TotalHotkeyAlpha", b, n], [ST, "Owner", b]); });
    const validators = hotkeys.map((h, uid) => permit(uid) ? uid : -1).filter(u => u >= 0);
    validators.forEach(uid => { const b = enc.account(hotkeys[uid]); reqs.push([ST, "Delegates", b], [ST, "ChildkeyTake", b, n], [ST, "ChildKeys", b, n], [ST, "ParentKeys", b, n]); });
    const r = await readMany(reqs);
    const neurons = hotkeys.map((hotkey, uid) => ({uid, hotkey, coldkey: r[2 * uid + 1] ?? null, validator: permit(uid), active: V.Active[uid] ?? false,
      stake: BigInt(r[2 * uid] ?? 0), incentive: perU16(V.Incentive[uid] ?? 0), dividends: perU16(V.Dividends[uid] ?? 0),
      consensus: perU16(V.Consensus[uid] ?? 0), vtrust: perU16(V.ValidatorTrust[uid] ?? 0), emission: BigInt(V.Emission[uid] ?? 0),
      lastUpdate: Number(V.LastUpdate[uid] ?? 0), take: null, childTake: null, children: [], parents: [], own: null, delegated: null}));
    validators.forEach((uid, i) => { const o = 2 * count + 4 * i, nr = neurons[uid];
      nr.take = r[o] == null ? null : perU16(r[o]) * 100; nr.childTake = r[o + 1] == null ? null : perU16(r[o + 1]) * 100;
      nr.children = (r[o + 2] ?? []).map(([p, h]) => ({proportion: pctOfMax(p), hotkey: h})); nr.parents = (r[o + 3] ?? []).map(([p, h]) => ({proportion: pctOfMax(p), hotkey: h})); });
    // A validator's own stake (its owner's), so the rest is delegated to it.
    await Promise.all(neurons.filter(x => x.validator && x.coldkey && x.stake > 0n).slice(0, 64).map(async x => {
      try {
        const wire = await call("StakeInfoRuntimeApi_get_stake_info_for_hotkey_coldkey_netuid", enc.concat(enc.account(x.hotkey), enc.account(x.coldkey), n));
        const s = new Scale(wire), has = s.u8();
        x.own = has ? readStakeInfo(s).stake : 0n; x.delegated = x.stake > x.own ? x.stake - x.own : 0n;
      } catch { /* leave own / delegated unknown */ }
    }));
    const w = P.SubnetEmissionWeights ?? [];
    const split = w.length >= 5 && w.some(x => BigInt(x) > 0n) ? {burn: pctOfMax(w[0]), recycle: pctOfMax(w[1]), owner: pctOfMax(w[2]), validators: pctOfMax(w[3]), miners: pctOfMax(w[4])} : null;
    return {netuid, block: head,
      settings: {tempo: P.Tempo, maxUids: P.MaxAllowedUids, uids: count, immunity: P.ImmunityPeriod, commitReveal: P.CommitRevealWeightsEnabled, weightsRateLimit: P.WeightsSetRateLimit == null ? null : Number(P.WeightsSetRateLimit),
        kappa: P.Kappa == null ? null : perU16(P.Kappa), activityCutoff: P.ActivityCutoff, minWeights: P.MinAllowedWeights, maxWeights: P.MaxWeightsLimit == null ? null : perU16(P.MaxWeightsLimit),
        burn: P.Burn == null ? null : BigInt(P.Burn), minBurn: P.MinBurn == null ? null : BigInt(P.MinBurn), maxBurn: P.MaxBurn == null ? null : BigInt(P.MaxBurn), burnHalfLife: P.BurnHalfLife ?? null, minNonImmune: P.MinNonImmuneUids ?? null},
      emission: {enabled: P.SubnetEmissionEnabled ?? true, ownerCutEnabled: P.OwnerCutEnabled ?? null, split, ownerCut: ownerCut == null ? null : perU16(ownerCut) * 100, lastEpochBlock: P.LastEpochBlock == null ? null : Number(P.LastEpochBlock),
        tempo: P.Tempo, pendingValidator: BigInt(P.PendingValidatorEmission ?? 0), pendingOwner: BigInt(P.PendingOwnerCut ?? 0)},
      neurons};
  }

  // ---- Holders ---------------------------------------------------------------------------------
  /** Top alpha holders per subnet (staked + free), for up to `max` accounts that hold any alpha. */
  async function alphaHolders({max = 5000} = {}) {
    const [stakers, freeKeys] = await Promise.all([keysPaged(storageKey(ST, "StakingHotkeys"), max), keysPaged(storageKey(ST, "FreeAlpha"), max * 4)]);
    const free = await rawMany(freeKeys), by = new Map(); // netuid → address → {staked, free}
    const add = (netuid, address, field, amount) => { if (!amount) return; const m = by.get(netuid) ?? by.set(netuid, new Map()).get(netuid); const e = m.get(address) ?? m.set(address, {staked: 0n, free: 0n}).get(address); e[field] += amount; };
    const coldkeys = new Set(stakers.map(k => tail(k)));
    for (const k of freeKeys) { // FreeAlpha: blake2_128 hash + coldkey + netuid (u16, little endian)
      const body = k.slice(2 + 64 + 32), ck = body.slice(0, 64), netuid = parseInt(body.slice(64, 66), 16) + 256 * parseInt(body.slice(66, 68), 16), v = free.get(k);
      coldkeys.add(ck); if (v) add(netuid, new Scale("0x" + ck).account(), "free", new Scale(v).u64());
    }
    const list = [...coldkeys];
    for (let i = 0; i < list.length; i += 40) {
      const part = list.slice(i, i + 40), arg = enc.concat(enc.compact(part.length), ...part.map(c => unhex("0x" + c)));
      try {
        const out = new Scale(await call("StakeInfoRuntimeApi_get_stake_info_for_coldkeys", arg));
        for (const [ck, infos] of out.vec(x => [x.account(), x.vec(readStakeInfo, 10000)], 10000)) for (const s of infos) add(s.netuid, ck, "staked", s.stake);
      } catch { /* a chunk the runtime can't answer is skipped */ }
    }
    const result = new Map();
    for (const [netuid, m] of by) result.set(netuid, [...m].map(([address, e]) => ({address, staked: e.staked, free: e.free, total: e.staked + e.free})).sort((a, b) => (b.total > a.total) - (b.total < a.total)));
    return result;
  }
  // ---- Daily yield per validator, per subnet ----------------------------------------------------
  /** For each subnet, the validators the subnet's last payout paid, with the daily return on the subnet token staked with them
   *  (see dailyYield). Chain storage only: no indexer. Map netuid → [{hotkey, rate}] best first. */
  async function validatorYields(netuids) {
    const per = await readMany(netuids.flatMap(n => [[ST, "Tempo", enc.u16(n)], [ST, "SubnetworkN", enc.u16(n)], [ST, "ValidatorPermit", enc.u16(n)]]));
    const reqs = [], meta = [];
    netuids.forEach((n, i) => { const tempo = Number(per[3 * i] ?? 0), permit = per[3 * i + 2] ?? [], count = Number(per[3 * i + 1] ?? 0);
      for (let uid = 0; uid < count; uid++) if (permit[uid]) { meta.push({netuid: n, tempo}); reqs.push([ST, "Keys", enc.u16(n), enc.u16(uid)]); } });
    const hot = await readMany(reqs), items = [], r2 = [];
    meta.forEach((m, i) => { if (!hot[i]) return; const b = enc.account(hot[i]), n = enc.u16(m.netuid); items.push({...m, hotkey: hot[i]});
      r2.push([ST, "AlphaDividendsPerSubnet", n, b], [ST, "TotalHotkeyAlphaLastEpoch", b, n], [ST, "TotalHotkeyAlpha", b, n]); });
    const v = await readMany(r2), out = new Map();
    items.forEach((it, i) => {
      const rate = dailyYield(BigInt(v[3 * i] ?? 0), v[3 * i + 1] == null ? null : BigInt(v[3 * i + 1]), BigInt(v[3 * i + 2] ?? 0), it.tempo);
      if (rate === null) return;
      (out.get(it.netuid) ?? out.set(it.netuid, []).get(it.netuid)).push({hotkey: it.hotkey, rate});
    });
    for (const list of out.values()) list.sort((a, b) => b.rate - a.rate);
    return out;
  }
  return {readMany, read, registrationSchedule, neuronCosts, subnetDetail, alphaHolders, validatorYields};
}

/** The first block at which a new subnet may be registered (0 = any time). */
export function nextAllowedBlock(schedule) { return schedule.nextAllowed ?? (schedule.lastBlock && schedule.spacing ? schedule.lastBlock + schedule.spacing : 0); }

/**
 * The daily return on a subnet token staked with one validator, as a fraction (0.012 = 1.2%), no compounding: what its stakers got at the
 * subnet's LAST payout, after the validator's take, divided by their stake just before it, scaled to a day (28,800 blocks ÷ tempo).
 * stakeBefore = stakeAfter − dividends when the stake just after the payout is known and larger, else the stake now.
 * null when there is nothing to show: no dividends, no tempo, or no stake.
 */
export function dailyYield(dividends, stakeAfter, stakeNow, tempo) {
  if (!(dividends > 0n) || !(tempo > 0)) return null;
  const before = stakeAfter != null && stakeAfter > dividends ? stakeAfter - dividends : stakeNow;
  if (!(before > 0n)) return null;
  return Number(dividends * 1_000_000_000n / before) / 1e9 * 28800 / tempo;
}
