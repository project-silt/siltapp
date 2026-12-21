// Follows a Silt v2 node's finalized chain and writes each block to the store. Only finalized
// blocks are indexed, so nothing is ever rolled back. A block is decoded with the metadata of the
// runtime that executed it (its parent's spec version), read once per spec version.
import {describeError} from "../portal/lib/meta.mjs";
import {readBlock, registryCache} from "../portal/lib/block.mjs";
import {rowsForBlock} from "./activity.mjs";

export {readBlock};

// JSON-RPC over HTTP, with a timeout.
export function httpRpc(url, {timeoutMs = 15_000, fetchImpl = globalThis.fetch} = {}) {
  let id = 0;
  return async (method, params = []) => {
    const r = await fetchImpl(url, {method: "POST", headers: {"content-type": "application/json"},
      body: JSON.stringify({id: ++id, jsonrpc: "2.0", method, params}), signal: AbortSignal.timeout(timeoutMs)});
    const j = await r.json();
    if (j.error) throw new Error(`${method}: ${j.error.message}`);
    return j.result;
  };
}

// Runs until signal aborts. log(msg) for progress; onBlock(height) after each write.
// `behind`: a node that keeps only recent state can't be read from block 1. With no stored height, start `behind` blocks under the finalized head instead, say so in the log and
// record it (meta "from", served as `from` in /v1/status) so the pages can say where their history starts. A block whose state is missing is never skipped: the index stalls on it and says why (meta "error").
export async function follow({rpc, store, from = 1, behind = 0, genesis = null, signal, log = () => {}, onBlock = () => {}, prefetch = 8, idleMs = 1000, backoffMs = [15_000, 60_000, 300_000]}) {
  const chainGenesis = await rpc("chain_getBlockHash", [0]);
  const pinned = store.meta("genesis") ?? genesis;
  if (pinned && pinned.toLowerCase() !== chainGenesis.toLowerCase()) throw new Error(`Node genesis ${chainGenesis} doesn't match the index (${pinned}).`);
  store.setMeta("genesis", chainGenesis);

  const registryAt = registryCache(rpc);
  let next = Number(store.meta("height") ?? from - 1) + 1, failures = 0;
  if (store.meta("from") === undefined || store.meta("from") === null) {
    if (store.meta("height") === undefined || store.meta("height") === null) {
      if (behind > 0) {
        const head = parseInt((await rpc("chain_getHeader", [await rpc("chain_getFinalizedHead")])).number, 16);
        next = Math.max(from, head - behind);
        log(`starting at block ${next} (finalized ${head} minus ${behind}): earlier blocks are not indexed`);
      }
      store.setMeta("from", next);
    } else store.setMeta("from", from);
  }
  const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); signal?.addEventListener("abort", () => { clearTimeout(t); r(); }, {once: true}); });

  while (!signal?.aborted) {
    let finalized;
    try { finalized = parseInt((await rpc("chain_getHeader", [await rpc("chain_getFinalizedHead")])).number, 16); }
    catch (e) { log("node unreachable: " + e.message); await sleep(5000); continue; }
    store.setMeta("finalized", finalized);
    if (next > finalized) { await sleep(idleMs); continue; }
    // Fetch a few blocks at once; write them in order.
    const heights = []; for (let h = next; h <= finalized && heights.length < prefetch; h++) heights.push(h);
    try {
      const blocks = await Promise.all(heights.map(h => readBlock(rpc, h, registryAt)));
      for (const b of blocks) {
        for (const x of b.skipped) log(`block ${b.height}: skipped extrinsic ${x.index} (${x.hash}), can't decode it: ${x.error}`);
        if (b.skipped.length) store.setMeta("skipped", Number(store.meta("skipped") ?? 0) + b.skipped.length); // a gap in the activity list must be visible: /v1/status `skipped`
        const rows = rowsForBlock(b, e => describeError(b.reg, e));
        store.writeBlock({height: b.height, hash: b.hash, time: b.time, ...rows});
        next = b.height + 1; failures = 0; store.setMeta("error", ""); onBlock(b.height);
      }
    } catch (e) {
      store.setMeta("error", `block ${next}: ${e.message}`.slice(0, 300));
      log(`block ${next}: ${e.message}` + (/discarded|UnknownBlock/.test(e.message) ? " — the node has pruned this block's state; index from an archive node (--state-pruning archive) or set SILTAPP_INDEX_FROM to a recent block" : ""));
      // Back off on repeated failures (15 s, then 60 s, then 5 min) so one slow block can't stack work on a busy node.
      const wait = backoffMs[Math.min(failures++, backoffMs.length - 1)]; log(`retrying block ${next} in ${wait / 1000} s`);
      await sleep(wait);
    }
  }
}
