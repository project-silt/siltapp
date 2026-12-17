// Silt v2 (Subtensor-based) reader. Standard Substrate RPC plus Silt slot digests.
// Block author: PreRuntime("SILT", SiltPreDigest{slot: u64, authority: u32, key_gen: u16}), 14 bytes.
// The authority field is the producer's index in the current validator set.
import {rpc, Reader} from "../vendor/wallet-network.mjs";
import {V2} from "./config.mjs";
import {distribution} from "./milestones.mjs";

const HASH = /^0x[0-9a-f]{64}$/;
const SILT_PRE_RUNTIME = /^0x0653494c5438/i; // PreRuntime(6) · "SILT" · compact length 14.
export const RECENT_COUNT = 12;
export const PRODUCER_WINDOW = 120;

// xxHash64 for storage keys (Twox128 = two seeds, little-endian).
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n,
  P4 = 9650029242287828579n, P5 = 2870177450012600261n, M = (1n << 64n) - 1n;
const rotl = (x, r) => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & M;
const round = (acc, input) => rotl((acc + input * P2) & M, 31) * P1 & M;
const merge = (acc, val) => ((acc ^ round(0n, val)) * P1 + P4) & M;
function le(bytes, i, n) { let v = 0n; for (let k = n - 1; k >= 0; k--) v = (v << 8n) | BigInt(bytes[i + k]); return v; }
export function xxh64(bytes, seed = 0n) {
  let i = 0, h;
  const len = bytes.length;
  if (len >= 32) {
    let v1 = (seed + P1 + P2) & M, v2 = (seed + P2) & M, v3 = seed, v4 = (seed - P1) & M;
    for (; i + 32 <= len; i += 32) {
      v1 = round(v1, le(bytes, i, 8)); v2 = round(v2, le(bytes, i + 8, 8));
      v3 = round(v3, le(bytes, i + 16, 8)); v4 = round(v4, le(bytes, i + 24, 8));
    }
    h = (rotl(v1, 1) + rotl(v2, 7) + rotl(v3, 12) + rotl(v4, 18)) & M;
    h = merge(merge(merge(merge(h, v1), v2), v3), v4);
  } else h = (seed + P5) & M;
  h = (h + BigInt(len)) & M;
  for (; i + 8 <= len; i += 8) h = (rotl(h ^ round(0n, le(bytes, i, 8)), 27) * P1 + P4) & M;
  if (i + 4 <= len) { h = (rotl(h ^ (le(bytes, i, 4) * P1 & M), 23) * P2 + P3) & M; i += 4; }
  for (; i < len; i++) h = rotl(h ^ (BigInt(bytes[i]) * P5 & M), 11) * P1 & M;
  h ^= h >> 33n; h = h * P2 & M; h ^= h >> 29n; h = h * P3 & M; h ^= h >> 32n;
  return h;
}
const hexLe = v => Array.from({length: 8}, (_, k) => Number((v >> BigInt(8 * k)) & 255n).toString(16).padStart(2, "0")).join("");
export function twox128(text) {
  const bytes = new TextEncoder().encode(text);
  return hexLe(xxh64(bytes, 0n)) + hexLe(xxh64(bytes, 1n));
}
export const storageKey = (pallet, item) => "0x" + twox128(pallet) + twox128(item);
const KEYS = {issuance: storageKey("Balances", "TotalIssuance"), validators: storageKey("Session", "Validators"),
  currentEra: storageKey("Staking", "CurrentEra"), erasTotalStake: storageKey("Staking", "ErasTotalStake")};
// Twox64Concat map key for a u32 (an era index).
export const erasTotalStakeKey = era => {
  const bytes = Uint8Array.from([0, 8, 16, 24].map(s => (era >>> s) & 255));
  return KEYS.erasTotalStake + hexLe(xxh64(bytes, 0n)) + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
};

export function siltPreDigest(logs) {
  const item = (logs ?? []).find(log => SILT_PRE_RUNTIME.test(log));
  if (!item) return null;
  const r = new Reader("0x" + item.slice(14));
  const slot = r.u64(), authority = r.u32(), keyGen = Number(r.int(2));
  r.done();
  return {slot, authority, keyGen};
}

// SCALE extrinsics: compact length prefix, then a version byte whose top bit marks a signed one.
export function signedCount(extrinsics) {
  let n = 0;
  for (const xt of extrinsics) {
    const r = new Reader(xt);
    r.count(1 << 24);
    if (r.byte() & 0x80) n++;
  }
  return n;
}

export function createV2(config = V2, {request = rpc} = {}) {
  const configured = Boolean(config.endpoint && HASH.test(config.genesis ?? ""));
  const call = (method, ...args) => request(config.endpoint, method, ...args);
  const show = n => config.heightOffset == null ? n : n + config.heightOffset;
  const unavailable = what => async () => { throw new Error(what + " isn’t available on Silt v2 in this version of Siltapp yet."); };
  const contexts = new Map();
  const seen = new Map();

  function number(header) {
    if (!/^0x[0-9a-f]{1,8}$/.test(header?.number ?? "")) throw new Error("Silt v2 block unavailable.");
    return Number.parseInt(header.number, 16);
  }
  function stamp(header) {
    const pre = siltPreDigest(header.digest?.logs);
    return {authority: pre ? pre.authority : null, timestampMs: pre ? Number(pre.slot) * config.slotMs : null};
  }
  async function u(key, at, width) {
    const raw = await call("state_getStorage", key, at);
    if (raw == null) return 0n;
    return new Reader(raw).int(width);
  }

  // Validator count and total staked. Either is null until the chain serves it (NPoS is being built).
  async function readStaking(at) {
    const set = await call("state_getStorage", KEYS.validators, at);
    const validators = set == null ? null : new Reader(set).count(1 << 16);
    const era = await call("state_getStorage", KEYS.currentEra, at);
    const total = era == null ? null : await call("state_getStorage", erasTotalStakeKey(new Reader(era).u32()), at);
    return {validators, totalStakedGrains: total == null ? null : String(new Reader(total).int(8))};
  }

  async function loadNetwork() {
    if (!configured) throw new Error("Silt v2 isn’t configured yet.");
    const genesis = await call("chain_getBlockHash", 0);
    if (genesis !== config.genesis) throw new Error("The Silt v2 observer returned a different genesis.");
    const [finalHash, bestHash] = await Promise.all([call("chain_getFinalizedHead"), call("chain_getBlockHash")]);
    const [finalHeader, bestHeader] = await Promise.all([call("chain_getHeader", finalHash), call("chain_getHeader", bestHash)]);
    const [issued] = await Promise.all([u(KEYS.issuance, bestHash, 8)]);
    const view = {schema: 1, source: "observer", network: config.name, genesis, height: show(number(bestHeader)), hash: bestHash,
      feeGrains: "0", markets: [], evidenceUrl: null, phase: "v2", finalizedHeight: show(number(finalHeader)),
      issuance: {mining: "0", staking: String(issued), burned: "0", total: String(issued)}, recentBlocks: [], nextSubnetCursor: null};
    contexts.set(bestHash, {head: bestHeader, hash: bestHash});
    if (contexts.size > 20) contexts.delete(contexts.keys().next().value);
    return view;
  }

  async function walk(view, count, withBodies) {
    const rows = [];
    let hash = view.hash;
    for (let i = 0; i < count && hash && !/^0x0{64}$/.test(hash); i++) {
      let row = seen.get(hash);
      if (!row || (withBodies && row.txCount == null)) {
        const block = withBodies ? (await call("chain_getBlock", hash))?.block : null;
        const header = block?.header ?? await call("chain_getHeader", hash);
        const {authority, timestampMs} = stamp(header);
        row = {height: show(number(header)), hash, parentHash: header.parentHash, timestampMs,
          producer: authority == null ? null : "Validator " + authority, txCount: block ? signedCount(block.extrinsics ?? []) : row?.txCount ?? null};
        seen.set(hash, row);
      }
      row = {...row, status: row.height <= view.finalizedHeight ? "finalized" : "provisional"};
      rows.push(row);
      hash = row.parentHash;
    }
    if (seen.size > 600) for (const key of [...seen.keys()].slice(0, seen.size - 600)) seen.delete(key);
    return rows;
  }

  async function readNetworkStats(view) {
    const recent = await walk(view, RECENT_COUNT, true);
    const tail = await walk(view, PRODUCER_WINDOW, false);
    const counts = new Map();
    for (const row of tail) if (row.producer) counts.set(row.producer, (counts.get(row.producer) ?? 0) + 1);
    const ends = tail.filter(r => r.timestampMs != null);
    const avg = ends.length > 1 ? (ends[0].timestampMs - ends.at(-1).timestampMs) / (ends[0].height - ends.at(-1).height) : null;
    const staking = await readStaking(view.hash).catch(() => ({validators: null, totalStakedGrains: null}));
    return {era: "v2", avgBlockMs: avg, avgWindow: tail.length, estimateBlockMs: avg, recent,
      producers: {...distribution(counts), window: tail.length, label: "validator", ...staking},
      supply: {minedGrains: null, issuedGrains: view.issuance.total, burnedGrains: "0"}};
  }

  async function readRecentBlocks(view) { return walk(view, 5, false); }
  async function readBlock(input, view) {
    const q = String(input).toLowerCase();
    const numeric = /^(0|[1-9][0-9]{0,9})$/.test(q);
    const n = numeric ? Number(q) - (config.heightOffset ?? 0) : null;
    if (numeric && (n < 0 || (n === 0 && config.heightOffset))) throw new Error("That height belongs to the proof-of-work chain."); // #400,000 is its last block; v2's genesis is reached by hash
    const id = numeric ? await call("chain_getBlockHash", n) : q;
    if (!HASH.test(id ?? "")) throw new Error("Block unavailable. Enter a block number or a known block hash.");
    const {block} = await call("chain_getBlock", id);
    // Silt v2's genesis block is not a second #400,000: that height is the first chain's last mined block. It has no height (the page says "Genesis").
    const own = number(block.header);
    return {height: own === 0 && config.heightOffset ? null : show(own), genesis: own === 0 && !!config.heightOffset, hash: id, parentHash: block.header.parentHash, stateRoot: block.header.stateRoot,
      extrinsicsRoot: block.header.extrinsicsRoot, extrinsicsCount: block.extrinsics.length};
  }

  return {era: "v2", configured, network: config, loadNetwork, readNetworkStats, readRecentBlocks, readBlock,
    readAccount: unavailable("Account lookup"), readFundedAccounts: unavailable("The account directory"),
    readRankedAccounts: unavailable("The account directory"), readMarket: unavailable("The Alpha Market"),
    readSubnet: unavailable("Subnet pages"), readSubnetPosition: unavailable("Subnet positions")};
}
