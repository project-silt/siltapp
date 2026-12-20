import test from "node:test";
import assert from "node:assert/strict";
import {PAGE_SIZE, createAccountsIndex, pageOf, rank, readAccounts} from "./accounts.mjs";
import {createApi} from "./server.mjs";
import {enc, storageKey, blake2_128Concat, twox64Concat, identity} from "../portal/lib/scale.mjs";
import {receivingAddress} from "../vendor/address.mjs";
import {descriptorAccount, ss58} from "../portal/lib/address.mjs";

const G = 1_000_000_000n;
const hex = b => "0x" + Buffer.from(b).toString("hex");
const id = n => { const b = new Uint8Array(32); new DataView(b.buffer).setUint32(0, n, false); b[31] = 7; return b; };
const addr = n => receivingAddress(hex(id(n)));
// SCALE compact for any size (big-integer mode over 2^30).
const compact = v => {
  v = BigInt(v);
  if (v < 64n) return Uint8Array.of(Number(v) << 2);
  if (v < 16384n) return enc.u16(Number((v << 2n) | 1n));
  if (v < 2n ** 30n) return enc.u32(Number((v << 2n) | 2n));
  let n = []; for (let x = v; x > 0n; x >>= 8n) n.push(Number(x & 255n));
  return enc.concat(Uint8Array.of(((n.length - 4) << 2) | 3), Uint8Array.from(n));
};
const u64 = v => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); return b; };
const accountInfo = (free, reserved) => hex(enc.concat(enc.u32(1), enc.u32(0), enc.u32(1), enc.u32(0), u64(free), u64(reserved), u64(0), u64(0)));
const ledger = (n, total, active, unlocking = []) => hex(enc.concat(id(n), compact(total), compact(active), compact(unlocking.length), ...unlocking.flatMap(v => [compact(v), compact(5)])));

const FINAL = "0x" + "ab".repeat(32), BLOCK = 12345;
const seenAt = new Set();
/** A fake node: a sorted key/value store behind the three storage calls the indexer uses. */
function fakeChain(state) {
  const sorted = () => [...state.keys()].sort();
  return async (method, params) => {
    if (method === "chain_getFinalizedHead") return FINAL;
    if (method === "chain_getHeader") return {number: "0x" + BLOCK.toString(16)};
    // every storage read must name the one finalized block
    if (method.startsWith("state_")) { const at = method === "state_getKeysPaged" ? params[3] : params[1]; seenAt.add(at); }
    if (method === "state_getKeysPaged") { const [prefix, count, start] = params; return sorted().filter(k => k.startsWith(prefix) && (!start || k > start)).slice(0, count); }
    if (method === "state_queryStorageAt") return [{block: "0x0", changes: params[0].map(k => [k, state.get(k) ?? null])}];
    if (method === "state_getStorage") return state.get(params[0]) ?? null;
    throw new Error("unexpected " + method);
  };
}
const put = (state, pallet, item, hasher, bytes, value) => state.set(storageKey(pallet, item, [hasher, bytes]), value);

// 130 accounts: balances that are all different, a few stakers, an order holder; issuance is the exact sum.
function world() {
  const state = new Map(); let issued = 0n;
  for (let n = 1; n <= 130; n++) {
    const free = BigInt(n) * 3n * G + BigInt(n); // grains, so rounding matters
    let reserved = 0n, held = 0n;
    if (n % 10 === 0) { const total = 4n * G, active = 3n * G; put(state, "Staking", "Ledger", blake2_128Concat, id(n), ledger(n, total, active, [G])); held += total; }
    if (n % 7 === 0) held += G / 2n + 5n; // an open order's escrow and deposit
    reserved = held; issued += free + reserved;
    put(state, "System", "Account", blake2_128Concat, id(n), accountInfo(free, reserved));
  }
  state.set(storageKey("Balances", "TotalIssuance"), hex(u64(issued)));
  state.set(storageKey("Sudo", "Key"), hex(id(130)));
  state.set(storageKey("Session", "Validators"), hex(enc.concat(compact(2), id(10), id(20))));
  put(state, "Staking", "Validators", twox64Concat, id(30), "0x00"); // a waiting candidate
  state.set(storageKey("SubtensorModule", "SubnetOwner", [identity, enc.u16(4)]), hex(id(40)));
  // Hotkeys: account 20 owns three, registered on subnets 3 (uid 0 with a validator permit, uid 1 without) and 5 (uid 0, no permit).
  // A hotkey with no owner on record, and one on the root network (0), are not roles.
  const reg = (netuid, hot, uid, ownerN) => {
    state.set(storageKey("SubtensorModule", "Uids", [identity, enc.u16(netuid)], [blake2_128Concat, id(hot)]), hex(enc.u16(uid)));
    if (ownerN) put(state, "SubtensorModule", "Owner", blake2_128Concat, id(hot), hex(id(ownerN)));
  };
  reg(3, 1001, 0, 20); reg(3, 1002, 1, 20); reg(5, 1003, 0, 20); reg(3, 1004, 2, null); reg(0, 1005, 0, 20);
  state.set(storageKey("SubtensorModule", "ValidatorPermit", [identity, enc.u16(3)]), hex(enc.concat(compact(3), Uint8Array.of(1, 0, 0))));
  state.set(storageKey("SubtensorModule", "ValidatorPermit", [identity, enc.u16(5)]), hex(enc.concat(compact(1), Uint8Array.of(0))));
  put(state, "System", "Account", blake2_128Concat, id(500), accountInfo(0n, 0n)); // an empty account is not listed
  return {state, issued};
}

test("reads every account with the staking split, and the totals add up to what was issued", async () => {
  const {state, issued} = world();
  const r = await readAccounts(fakeChain(state));
  assert.equal(r.rows.length, 130);
  assert.equal(r.rows.reduce((s, x) => s + x.total, 0n), issued);
  assert.equal(r.issuance, issued);
  const a = r.rows.find(x => x.address === addr(10));
  assert.equal(a.staked, 3n * G); assert.equal(a.unlocking, G); assert.equal(a.reserved, 0n);
  assert.equal(a.total, a.free + a.staked + a.unlocking + a.reserved);
  const o = r.rows.find(x => x.address === addr(7));
  assert.equal(o.staked, 0n); assert.equal(o.reserved, G / 2n + 5n);
});

test("roles come only from the chain: validators (active and waiting), subnet owners, hotkeys by permit, the sudo key; empty accounts are left out", async () => {
  const r = await readAccounts(fakeChain(world().state));
  const roles = n => r.rows.find(x => x.address === addr(n))?.roles;
  assert.deepEqual(roles(10), [{role: "validator", waiting: false}]);
  assert.deepEqual(roles(30), [{role: "validator", waiting: true}], "a waiting candidate is the same role, flagged");
  assert.deepEqual(roles(130), [{role: "stewards"}]);
  assert.deepEqual(roles(40), [{role: "subnet-owner", netuid: 4}]);
  assert.deepEqual(roles(3), [], "an account the chain says nothing about has no roles");
  assert.equal(r.rows.some(x => x.address === addr(500)), false);
});

test("an account with several roles gets each of them, once, in display order", async () => {
  const r = await readAccounts(fakeChain(world().state));
  assert.deepEqual(r.rows.find(x => x.address === addr(20)).roles, [
    {role: "validator", waiting: false},
    {role: "subnet-validator", netuid: 3},
    {role: "subnet-miner", netuid: 3},
    {role: "subnet-miner", netuid: 5}]);
  // the unowned hotkey (1004) and the root-network hotkey (1005) add nothing
});

test("every read in one refresh is pinned to the same finalized block, which the page reports", async () => {
  seenAt.clear();
  const r = await readAccounts(fakeChain(world().state));
  assert.deepEqual([...seenAt], [FINAL]);
  assert.equal(r.block, 12345); assert.equal(r.hash, FINAL);
  const snap = {ranked: rank(r), issuance: r.issuance, block: r.block, at: 1};
  assert.equal(pageOf(snap, 1).block, 12345);
});

test("sorted largest first, ranked from 1, ties broken by address, shares in basis points", () => {
  const rows = [["b", 5n], ["a", 5n], ["c", 90n]].map(([address, t]) => ({address, total: t * G, free: t * G, staked: 0n, unlocking: 0n, reserved: 0n, roles: []}));
  const ranked = rank({rows, issuance: 100n * G});
  assert.deepEqual(ranked.map(x => [x.rank, x.address, x.shareBp]), [[1, "c", 9000], [2, "a", 500], [3, "b", 500]]);
});

test("pages of 50, the right rows on each, header counts and the update time", async () => {
  const {state, issued} = world();
  const r = await readAccounts(fakeChain(state));
  const snap = {ranked: rank(r), issuance: r.issuance, at: 1234};
  const p1 = pageOf(snap, 1), p2 = pageOf(snap, 2), p3 = pageOf(snap, 3), p4 = pageOf(snap, 4);
  assert.equal(PAGE_SIZE, 50);
  assert.deepEqual([p1.rows.length, p2.rows.length, p3.rows.length, p4.rows.length], [50, 50, 30, 0]);
  assert.equal(p1.pages, 3); assert.equal(p1.accounts, 130); assert.equal(p1.updatedAt, 1234); assert.equal(p1.issuance, String(issued));
  assert.equal(p1.rows[0].rank, 1); assert.equal(p2.rows[0].rank, 51); assert.equal(p3.rows[29].rank, 130);
  const totals = [...p1.rows, ...p2.rows, ...p3.rows].map(x => BigInt(x.total));
  assert.deepEqual(totals, [...totals].sort((a, b) => (a > b ? -1 : a < b ? 1 : 0)));
  assert.equal(p1.holders, r.rows.filter(x => x.total >= G).length);
  assert.ok(p1.rows.every(x => typeof x.total === "string" && Number.isInteger(x.shareBp)));
  // across all pages the paged rows add up to the issuance, to the grain
  assert.equal(totals.reduce((s, x) => s + x, 0n), issued);
});

test("the API: /v1/accounts?page=N, 503 before the first read, 400 for a bad page, and a failed read keeps the old list", async () => {
  const {state} = world();
  let fail = false;
  const rpc = fakeChain(state);
  const idx = createAccountsIndex({rpc: (m, p) => fail ? Promise.reject(new Error("node down")) : rpc(m, p), everyMs: 1e9, now: () => 42});
  const api = createApi({meta: () => null}, {accounts: idx});
  assert.equal(api("/v1/accounts", new URLSearchParams())[0], 503);
  await idx.refresh();
  const [status, body] = api("/v1/accounts", new URLSearchParams("page=2"));
  assert.equal(status, 200); assert.equal(body.page, 2); assert.equal(body.rows[0].rank, 51); assert.equal(body.updatedAt, 42);
  assert.equal(api("/v1/accounts", new URLSearchParams("page=0"))[0], 400);
  const one = api("/v1/accounts", new URLSearchParams("address=" + addr(20)));
  assert.equal(one[0], 200); assert.equal(one[1].row.roles.length, 4); assert.equal(one[1].block, 12345);
  assert.equal(api("/v1/accounts", new URLSearchParams("address=" + addr(600)))[1].row, null, "not listed: no row");
  assert.equal(api("/v1/accounts", new URLSearchParams("address=%3Cscript%3E"))[0], 400);
  assert.equal(api("/v1/accounts", new URLSearchParams("page=abc"))[0], 400);
  fail = true; await idx.refresh();
  assert.equal(api("/v1/accounts", new URLSearchParams("page=1"))[1].accounts, 130, "the last good list stays");
});

test("?address= goes through the indexer's own address check (normalize): a good 5… finds its row, anything else is a 400", async () => {
  const d = Uint8Array.from({length: 66}, (_, i) => i === 0 ? 2 : i === 1 ? 4 : (i * 37 + 11) & 255);
  const five = ss58(descriptorAccount(d));
  const row = {rank: 1, address: five, total: G, free: G, staked: 0n, unlocking: 0n, reserved: 0n, shareBp: 1, roles: [{role: "stewards"}]};
  const idx = createAccountsIndex({rpc: null, everyMs: 1e9, now: () => 1, read: async () => ({rows: [row], issuance: G, block: 9, hash: "0x1"})});
  await idx.refresh();
  const api = createApi({meta: () => null}, {accounts: idx});
  for (const a of [five]) { const [st, body] = api("/v1/accounts", new URLSearchParams("address=" + a)); assert.equal(st, 200); assert.deepEqual(body.row.roles, [{role: "stewards"}]); }
  assert.equal(api("/v1/accounts", new URLSearchParams("address=notanaddress"))[0], 400);
  assert.equal(api("/v1/accounts", new URLSearchParams("address=" + five.slice(0, -1) + "x"))[0], 400, "a bad check digit is refused, not looked up");
});
