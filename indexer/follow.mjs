// Follows a Silt v2 node's finalized chain and writes each block to the store. Only finalized
// blocks are indexed, so nothing is ever rolled back. A block is decoded with the metadata of the
// runtime that executed it (its parent's spec version), read once per spec version.
import {readRegistry, decodeEvents, decodeExtrinsic, describeError} from "../portal/lib/meta.mjs";
import {hex, unhex} from "../portal/lib/scale.mjs";
import {blake2b256} from "../vendor/address.mjs";
import {rowsForBlock} from "./activity.mjs";

const EVENTS_KEY = "0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7"; // System.Events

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

export async function readBlock(rpc, height, registryAt) {
  const hash = await rpc("chain_getBlockHash", [height]);
  if (!hash) throw new Error(`No block ${height} yet.`);
  const [{block}, eventsWire] = await Promise.all([rpc("chain_getBlock", [hash]), rpc("state_getStorage", [EVENTS_KEY, hash])]);
  const reg = await registryAt(height === 0 ? hash : block.header.parentHash);
  const events = decodeEvents(reg, eventsWire);
  let time = null;
  const skipped = [];
  // One extrinsic the indexer can't decode is skipped (and reported), not a reason to stop the
  // chain. It keeps its place, so events still line up with their extrinsic index.
  const extrinsics = block.extrinsics.map((x, i) => {
    const xhash = hex(blake2b256(unhex(x)));
    let d;
    try { d = decodeExtrinsic(reg, x); }
    catch (e) { skipped.push({index: i, hash: xhash, error: e.message}); return {hash: xhash, signer: null, call: null}; }
    if (d.call.pallet === "Timestamp" && d.call.method === "set") time = Number(d.call.args.now);
    return {hash: xhash, signer: d.signer, call: d.call};
  });
  return {height, hash, time: time ?? 0, extrinsics, events, reg, skipped};
}

// Runs until signal aborts. log(msg) for progress; onBlock(height) after each write.
export async function follow({rpc, store, from = 1, genesis = null, signal, log = () => {}, onBlock = () => {}, prefetch = 8, idleMs = 1000}) {
  const chainGenesis = await rpc("chain_getBlockHash", [0]);
  const pinned = store.meta("genesis") ?? genesis;
  if (pinned && pinned.toLowerCase() !== chainGenesis.toLowerCase()) throw new Error(`Node genesis ${chainGenesis} doesn't match the index (${pinned}).`);
  store.setMeta("genesis", chainGenesis);

  const registries = new Map(); // spec version → registry
  const registryAt = async at => {
    const spec = (await rpc("state_getRuntimeVersion", [at])).specVersion;
    if (!registries.has(spec)) registries.set(spec, rpc("state_getMetadata", [at]).then(readRegistry));
    try { return await registries.get(spec); } catch (e) { registries.delete(spec); throw e; }
  };
  let next = Number(store.meta("height") ?? from - 1) + 1;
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
        const rows = rowsForBlock(b, e => describeError(b.reg, e));
        store.writeBlock({height: b.height, hash: b.hash, time: b.time, ...rows});
        next = b.height + 1; onBlock(b.height);
      }
    } catch (e) {
      log(`block ${next}: ${e.message}` + (/discarded|UnknownBlock/.test(e.message) ? " — the node has pruned this block's state; index from an archive node (--state-pruning archive) or set SILTAPP_INDEX_FROM to a recent block" : ""));
      await sleep(3000);
    }
  }
}
