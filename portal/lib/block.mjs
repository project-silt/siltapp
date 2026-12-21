// Reads one block: its extrinsics and events, decoded with the metadata of the runtime that executed
// it (its parent's spec version). Shared by the indexer and the portal's explorer pages.
// rpc(method, params) → result.
import {readRegistry, decodeEvents, decodeExtrinsic} from "./meta.mjs";
import {hex, unhex} from "./scale.mjs";
import {blake2b256} from "../../vendor/address.mjs";
import {describe} from "./describe.mjs";

export const EVENTS_KEY = "0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7"; // System.Events

/** registryAt(blockHash) → the registry for that block's runtime, fetched once per spec version. */
export function registryCache(rpc) {
  const registries = new Map(); // spec version → registry
  return async at => {
    const spec = (await rpc("state_getRuntimeVersion", [at])).specVersion;
    if (!registries.has(spec)) registries.set(spec, rpc("state_getMetadata", [at]).then(readRegistry));
    try { return await registries.get(spec); } catch (e) { registries.delete(spec); throw e; }
  };
}

export async function readBlock(rpc, id, registryAt) {
  const hash = typeof id === "number" ? await rpc("chain_getBlockHash", [id]) : id;
  if (!hash) throw new Error(`No block ${id} yet.`);
  const [got, eventsWire] = await Promise.all([rpc("chain_getBlock", [hash]), rpc("state_getStorage", [EVENTS_KEY, hash])]);
  if (!got) throw new Error(`No block ${id}.`);
  const block = got.block, height = parseInt(block.header.number, 16);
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
    catch (e) { skipped.push({index: i, hash: xhash, length: (x.length - 2) / 2, error: e.message}); return {hash: xhash, length: (x.length - 2) / 2, signer: null, call: null}; }
    if (d.call.pallet === "Timestamp" && d.call.method === "set") time = Number(d.call.args.now);
    return {hash: xhash, signer: d.signer, call: d.call};
  });
  return {height, hash, parentHash: block.header.parentHash, time: time ?? 0, extrinsics, events, reg, skipped};
}

/**
 * A read block in explorer terms: each extrinsic with its signer, plain words, result and fee, and
 * the events (each with the extrinsic it belongs to, or null for the block's own).
 */
export function explainBlock(b, describeError) {
  const byExtrinsic = new Map();
  b.events.forEach((e, i) => { const k = e.extrinsic ?? null; if (!byExtrinsic.has(k)) byExtrinsic.set(k, []); byExtrinsic.get(k).push({...e, i}); });
  const extrinsics = b.extrinsics.map((x, idx) => {
    const evs = byExtrinsic.get(idx) ?? [];
    const failed = evs.find(e => e.pallet === "System" && e.name === "ExtrinsicFailed");
    const itemFailed = evs.filter(e => e.pallet === "Utility" && e.name === "ItemFailed");
    const steps = itemFailed.length + evs.filter(e => e.pallet === "Utility" && e.name === "ItemCompleted").length;
    const partial = !failed && itemFailed.length ? {failed: itemFailed.length, total: steps, error: describeError(itemFailed[0].data.error ?? itemFailed[0].data[0])} : null;
    const fee = evs.find(e => e.pallet === "TransactionPayment" && e.name === "TransactionFeePaid");
    const d = x.call ? describe(x.call, evs) : {kind: "Unreadable", summary: "This transaction couldn’t be decoded."};
    return {idx, id: `${b.height}-${idx}`, hash: x.hash, length: x.length ?? null, signer: x.signer, pallet: x.call?.pallet ?? null, method: x.call?.method ?? null, args: x.call?.args ?? null,
      kind: d.kind, summary: d.summary, ok: !failed, partial, error: failed ? describeError(failed.data.dispatch_error ?? failed.data[0]) : null,
      fee: fee ? BigInt(fee.data.actual_fee) : null, events: evs.length};
  });
  const events = b.events.map((e, i) => ({i, extrinsic: e.extrinsic ?? null, pallet: e.pallet, name: e.name, data: e.data}));
  return {height: b.height, hash: b.hash, parentHash: b.parentHash, time: b.time, extrinsics, events,
    signed: extrinsics.filter(x => x.signer).length};
}
