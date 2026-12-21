// The accounts list: every account that holds SILT, largest first, read from the chain every few minutes and served from memory.
// Browsers never page through chain storage themselves. Read-only: System.Account, Staking.Ledger, and the few records that
// say what an account is (validators, subnet owners, hotkeys it owns and where they are registered, the sudo key). Nothing here is a name or a guess.
import {Scale, storageKey} from "../portal/lib/scale.mjs";
import {decodeAccountInfo, decodeLedger} from "../portal/lib/account-decode.mjs";

export const PAGE_SIZE = 50;
const GRAIN = 1_000_000_000n;
const KEYS_PER_PAGE = 1000, VALUES_PER_QUERY = 200;

const keysUnder = async (rpc, prefix, at, max = 2_000_000) => {
  const out = []; let start = null;
  while (out.length < max) {
    const page = await rpc("state_getKeysPaged", [prefix, KEYS_PER_PAGE, start, at]);
    out.push(...page); if (page.length < KEYS_PER_PAGE) break; start = page[page.length - 1];
  }
  return out;
};
const valuesOf = async (rpc, keys, at) => {
  const out = new Map();
  for (let i = 0; i < keys.length; i += VALUES_PER_QUERY) {
    const [set] = await rpc("state_queryStorageAt", [keys.slice(i, i + VALUES_PER_QUERY), at]);
    for (const [k, v] of set?.changes ?? []) if (v) out.set(k, v);
  }
  return out;
};
const owner = key => new Scale("0x" + key.slice(-64)).account(); // the account is the last 32 bytes of the key
const num = w => { if (!w) return 0n; const r = new Scale(w); return r.rest >= 16 ? r.u128() : r.u64(); };

const ORDER = {stewards: 0, validator: 1, "subnet-owner": 2, "subnet-validator": 3, "subnet-miner": 4};
/** Stable order for display: stewards, chain validator (active first), subnet owner, subnet validator, subnet miner; then by subnet number. */
export const sortRoles = rs => rs.sort((a, b) => ORDER[a.role] - ORDER[b.role] || Number(!!a.waiting) - Number(!!b.waiting) || (a.netuid ?? 0) - (b.netuid ?? 0));

/**
 * The hotkeys each account owns (SubtensorModule.Owner: hotkey -> coldkey) that are registered on a subnet (Uids: netuid, hotkey -> uid),
 * as "subnet-validator" when that uid holds a validator permit on the subnet and "subnet-miner" when it doesn't. Returns [[coldkey, role], ...].
 */
export async function readHotkeyRoles(rpc, at) {
  const uidKeys = await keysUnder(rpc, storageKey("SubtensorModule", "Uids"), at);
  if (!uidKeys.length) return [];
  const [uidVals, ownerKeys, permitKeys] = await Promise.all([valuesOf(rpc, uidKeys, at), keysUnder(rpc, storageKey("SubtensorModule", "Owner"), at), keysUnder(rpc, storageKey("SubtensorModule", "ValidatorPermit"), at)]);
  const [ownerVals, permitVals] = await Promise.all([valuesOf(rpc, ownerKeys, at), valuesOf(rpc, permitKeys, at)]);
  const coldkeyOf = new Map(); for (const [k, w] of ownerVals) coldkeyOf.set(owner(k), new Scale(w).account());
  const permits = new Map(); // netuid -> bool[] by uid
  for (const [k, w] of permitVals) { const s = new Scale(w); permits.set(new Scale("0x" + k.slice(-4)).u16(), s.vec(x => x.bool(), 65_536)); }
  const out = [];
  for (const k of uidKeys) {
    const w = uidVals.get(k); if (!w) continue;
    const hotkey = owner(k), cold = coldkeyOf.get(hotkey); if (!cold) continue;
    const netuid = new Scale("0x" + k.slice(2 + 64, 2 + 64 + 4)).u16(), uid = new Scale(w).u16();
    if (netuid === 0) continue; // the root network is not a subnet with miners
    out.push([cold, {role: permits.get(netuid)?.[uid] ? "subnet-validator" : "subnet-miner", netuid}]);
  }
  return out;
}

/**
 * Reads the whole list once, all of it from ONE finalized block (every call carries the same `at`), so the totals can't drift
 * across blocks or reflect one that is later dropped. Returns {rows (unsorted), issuance, block, hash}. `rpc(method, params)` is a JSON-RPC caller.
 */
export async function readAccounts(rpc) {
  const at = await rpc("chain_getFinalizedHead");
  const block = parseInt((await rpc("chain_getHeader", [at])).number, 16);
  const accKeys = await keysUnder(rpc, storageKey("System", "Account"), at);
  const ledKeys = await keysUnder(rpc, storageKey("Staking", "Ledger"), at);
  const [accVals, ledVals] = await Promise.all([valuesOf(rpc, accKeys, at), valuesOf(rpc, ledKeys, at)]);
  const ledgers = new Map();
  for (const [k, w] of ledVals) { try { const l = decodeLedger(w); if (l) ledgers.set(owner(k), l); } catch { /* an account whose ledger can't be read counts as unstaked */ } }

  // What the chain itself says an account is: roles. Every read below carries the same `at` as the balances.
  const roles = new Map(); // address -> Map(key -> role)
  const add = (a, role) => { const m = roles.get(a) ?? roles.set(a, new Map()).get(a); m.set(role.role + ":" + (role.netuid ?? ""), role); };
  const [sudo, active, cands, ownerKeys] = await Promise.all([
    rpc("state_getStorage", [storageKey("Sudo", "Key"), at]).catch(() => null),
    rpc("state_getStorage", [storageKey("Session", "Validators"), at]).catch(() => null),
    keysUnder(rpc, storageKey("Staking", "Validators"), at).catch(() => []),
    keysUnder(rpc, storageKey("SubtensorModule", "SubnetOwner"), at).catch(() => [])]);
  if (sudo) add(new Scale(sudo).account(), {role: "stewards"}); // the sudo key is the stewards' multisig; it goes away when sudo is removed
  const ownerVals = await valuesOf(rpc, ownerKeys, at).catch(() => new Map());
  for (const [k, w] of ownerVals) { const netuid = new Scale("0x" + k.slice(-4)).u16(); if (netuid > 0) add(new Scale(w).account(), {role: "subnet-owner", netuid}); }
  const activeSet = new Set(active ? new Scale(active).vec(x => x.account(), 100_000) : []);
  for (const a of activeSet) add(a, {role: "validator", waiting: false});
  for (const k of cands) { const a = owner(k); if (!activeSet.has(a)) add(a, {role: "validator", waiting: true}); }
  for (const [a, r] of await readHotkeyRoles(rpc, at).catch(() => [])) add(a, r);

  const rows = [];
  for (const [k, w] of accVals) {
    let b; try { b = decodeAccountInfo(w); } catch { continue; }
    const address = owner(k), l = ledgers.get(address);
    const held = b.reserved; // the chain's reserved figure includes the stake (staking is a hold)
    const staked = l ? l.active : 0n, ledgerTotal = l ? l.total : 0n;
    const unlocking = ledgerTotal > staked ? ledgerTotal - staked : 0n;
    const reserved = held > ledgerTotal ? held - ledgerTotal : 0n; // what is left: orders and their deposits
    const total = b.free + staked + unlocking + reserved;
    if (total > 0n) rows.push({address, free: b.free, staked, unlocking, reserved, total, roles: sortRoles([...(roles.get(address)?.values() ?? [])])});
  }
  const issuance = num(await rpc("state_getStorage", [storageKey("Balances", "TotalIssuance"), at]));
  return {rows, issuance, block, hash: at};
}

/** Sorted, ranked, with each account's share of everything issued (basis points, so no floats cross the wire). */
export function rank({rows, issuance}) {
  const sorted = [...rows].sort((a, b) => (a.total === b.total ? (a.address < b.address ? -1 : 1) : a.total > b.total ? -1 : 1));
  return sorted.map((r, i) => ({rank: i + 1, ...r, shareBp: issuance > 0n ? Number((r.total * 10_000n) / issuance) : 0}));
}

const rowJson = r => ({rank: r.rank, address: r.address, total: String(r.total), free: String(r.free), staked: String(r.staked), unlocking: String(r.unlocking),
  reserved: String(r.reserved), shareBp: r.shareBp, roles: r.roles});

/** One account's row from the same snapshot (null when it holds no SILT, so it isn't listed). Used for the role icons on the Account page. */
export function rowOf(snapshot, address) {
  const r = snapshot.ranked.find(x => x.address === address);
  return {updatedAt: snapshot.at, block: snapshot.block ?? null, row: r ? rowJson(r) : null};
}

/** The JSON for one page. Amounts are strings of grains. */
export function pageOf(snapshot, page) {
  const {ranked, issuance, at, block} = snapshot;
  const pages = Math.max(1, Math.ceil(ranked.length / PAGE_SIZE));
  const rows = ranked.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(rowJson);
  return {updatedAt: at, block: block ?? null, page, pages, pageSize: PAGE_SIZE, accounts: ranked.length,
    holders: ranked.filter(r => r.total >= GRAIN).length, issuance: String(issuance), rows};
}

/** Keeps a snapshot in memory and re-reads it every `everyMs`. A failed read leaves the last good snapshot (and its time) in place. */
export function createAccountsIndex({rpc, everyMs = 5 * 60_000, now = () => Date.now(), log = () => {}, read = readAccounts}) {
  let snapshot = null, timer = null, running = null;
  const refresh = () => running ??= (async () => {
    try { const r = await read(rpc); snapshot = {ranked: rank(r), issuance: r.issuance, block: r.block, at: now()}; }
    catch (e) { log("accounts read failed: " + e.message); }
    finally { running = null; }
  })();
  return {
    start() { void refresh(); timer = setInterval(refresh, everyMs); timer.unref?.(); },
    stop() { clearInterval(timer); },
    refresh,
    page(n) { return snapshot ? pageOf(snapshot, n) : null; },
    one(address) { return snapshot ? rowOf(snapshot, address) : null; },
    get snapshot() { return snapshot; },
  };
}
