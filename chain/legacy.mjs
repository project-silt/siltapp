// Proof-of-work Silt mainnet (blocks 0 to 400,000): observer RPC plus the history index.
import {rpc} from "../vendor/wallet-network.mjs";
import {createExplorer} from "../live.mjs";
import {readHistory} from "../history-ui.mjs";
import {miningTimestamp} from "../block-clock.mjs";
import {LEGACY} from "./config.mjs";
import {averageBlockMs, distribution} from "./milestones.mjs";

const HASH = /^0x[0-9a-f]{64}$/;
const ACCOUNT = /^0x[0-9a-f]{64}$/;
export const RECENT_COUNT = 12;
export const PRODUCER_WINDOW = 1200;   // About an hour of blocks when the index serves /overview.
export const FALLBACK_WINDOW = 60;     // Per-block history reads when it does not.
export const AVERAGE_WINDOW = 1200;    // Shown average block time.
export const ESTIMATE_WINDOW = 28800;  // About a day: steadier countdown estimates.

function checkRecent(row) {
  if (!Number.isSafeInteger(row?.height) || !HASH.test(row.hash ?? "")) throw new Error("History returned an invalid block.");
  return {height: row.height, hash: row.hash, status: row.status,
    timestampMs: Number.isSafeInteger(row.timestampMs) ? row.timestampMs : null,
    producer: ACCOUNT.test(row.miner ?? "") ? row.miner : null,
    txCount: Number.isSafeInteger(row.transactions) && row.transactions >= 0 ? row.transactions : null};
}

export function createLegacy(network = LEGACY, {request = rpc, history = readHistory} = {}) {
  const explorer = createExplorer(network, request);
  const call = (method, ...args) => request(network.endpoint, method, ...args);
  const blockCache = new Map();

  async function stampAt(height) {
    if (height < 1) return null;
    const hash = await call("chain_getBlockHash", height);
    if (!HASH.test(hash)) return null;
    const header = await call("chain_getHeader", hash);
    return {height, timestampMs: miningTimestamp(header?.digest?.logs ?? [])};
  }

  async function averages(view) {
    const head = view.height;
    // Block 0 carries no mining clock, so a young chain measures from block 1.
    const reads = [head, Math.max(1, head - AVERAGE_WINDOW), Math.max(1, head - ESTIMATE_WINDOW)].map(h =>
      stampAt(h).catch(() => null));
    const [now, hour, day] = await Promise.all(reads);
    const hourly = averageBlockMs(now, hour), daily = averageBlockMs(now, day);
    return {avgBlockMs: hourly ?? daily, avgWindow: Math.min(head - 1, hourly ? AVERAGE_WINDOW : ESTIMATE_WINDOW),
      estimateBlockMs: daily ?? hourly};
  }

  // Preferred: one /overview read. Fallback: individual /blocks reads, cached by hash.
  async function producers(view, signal) {
    try {
      const data = await history("/overview?blocks=" + PRODUCER_WINDOW, network.genesis, signal);
      const recent = (data.recent ?? []).slice(0, RECENT_COUNT).map(checkRecent);
      const counts = new Map();
      for (const row of data.producers?.counts ?? []) {
        if (ACCOUNT.test(row.account) && Number.isSafeInteger(row.blocks) && row.blocks > 0) counts.set(row.account, row.blocks);
      }
      return {recent, window: data.producers?.window ?? PRODUCER_WINDOW, counts, indexedHeight: data.indexedHeight};
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error.status !== 404) throw error;
    }
    const top = Math.min(view.height, (await history("/status", network.genesis, signal)).indexedHeight ?? view.height);
    const heights = [];
    for (let h = top; h >= 1 && heights.length < FALLBACK_WINDOW; h--) heights.push(h);
    const rows = [];
    let next = 0;
    async function worker() {
      while (next < heights.length) {
        const h = heights[next++];
        const cached = blockCache.get(h);
        if (cached) { rows.push(cached); continue; }
        try {
          const {block} = await history("/blocks/" + h, network.genesis, signal);
          const row = checkRecent({...block, miner: block.reward?.account, transactions: block.transactions?.length});
          if (row.status === "finalized" || h < top - 100) blockCache.set(h, row);
          rows.push(row);
        } catch (error) { if (signal?.aborted) throw error; }
      }
    }
    await Promise.all(Array.from({length: 6}, worker));
    if (blockCache.size > 400) for (const key of [...blockCache.keys()].slice(0, blockCache.size - 400)) blockCache.delete(key);
    rows.sort((a, b) => b.height - a.height);
    const counts = new Map();
    for (const row of rows) if (row.producer) counts.set(row.producer, (counts.get(row.producer) ?? 0) + 1);
    return {recent: rows.slice(0, RECENT_COUNT), window: rows.length, counts, indexedHeight: top};
  }

  async function readNetworkStats(view, signal) {
    const [timing, made] = await Promise.all([averages(view).catch(() => ({})), producers(view, signal).catch(() => null)]);
    return {era: "pow", ...timing,
      recent: made?.recent ?? null,
      producers: made ? {...distribution(made.counts), window: made.window, label: "miner"} : null,
      supply: {minedGrains: view.issuance?.mining ?? "0", issuedGrains: String(BigInt(view.issuance?.mining ?? 0) + BigInt(view.issuance?.staking ?? 0)),
        burnedGrains: view.issuance?.burned ?? "0"}};
  }

  return {...explorer, readNetworkStats, era: "pow", network};
}
