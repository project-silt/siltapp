import {HASH} from "./store.mjs";

function headerHeight(header) {
  if (typeof header?.number !== "string" || !/^0x[0-9a-f]{1,8}$/i.test(header.number)) {
    throw new Error("Observer returned an invalid header height.");
  }
  return Number(header.number);
}

function requireHash(hash) {
  if (!HASH.test(hash)) throw new Error("Observer did not return a block hash.");
  return hash;
}

// One limit applies to block lookups and receipt reads combined, including decoder calls.
export function limitRpc(request, concurrency = 6) {
  let active = 0;
  const waiting = [];
  return async function call(...args) {
    if (active >= concurrency) await new Promise(resolve => waiting.push(resolve));
    else active++;
    try { return await request(...args); }
    finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

async function commonAncestor(store, call, bestHeight) {
  const current = store.tip();
  if (!current) return {height:-1, hash:null};
  const upper = Math.min(current.height, bestHeight);
  const known = store.hashAt(upper);
  if (requireHash(await call("chain_getBlockHash", upper)) === known) {
    if (bestHeight < current.height) throw new Error("Observer is behind the indexed branch.");
    return {height:upper, hash:known};
  }
  let low = Math.max(0, store.checkpoint().height), high = upper;
  if (low > high || requireHash(await call("chain_getBlockHash", low)) !== store.hashAt(low)) {
    throw new Error("Observer disagrees with the indexed checkpoint.");
  }
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (requireHash(await call("chain_getBlockHash", mid)) === store.hashAt(mid)) low = mid;
    else high = mid;
  }
  return {height:low, hash:store.hashAt(low)};
}

// Decode at immutable hashes. Recheck the last height before publishing a contiguous batch.
// A snapshot of a PoW fork may subsequently change. The next poll replaces it atomically.
export async function syncStep(store, call, decode, {batchSize=16}={}) {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 64) throw new Error("Invalid history batch size.");
  const [genesis, head, finalHash] = await Promise.all([
    call("chain_getBlockHash", 0), call("chain_getBlockHash"), call("chain_getFinalizedHead")
  ]);
  if (genesis !== store.genesis) throw new Error("Observer genesis differs from the pinned history database.");
  requireHash(head); requireHash(finalHash);
  const [bestHeader, finalHeader] = await Promise.all([call("chain_getHeader",head),call("chain_getHeader", finalHash)]);
  const bestHeight = headerHeight(bestHeader), finalizedHeight = headerHeight(finalHeader);
  store.bestHeight = bestHeight;
  if (finalizedHeight > bestHeight || finalizedHeight < store.checkpoint().height ||
      requireHash(await call("chain_getBlockHash", finalizedHeight)) !== finalHash) {
    throw new Error("Observer cannot confirm the indexed checkpoint.");
  }
  const ancestor = await commonAncestor(store,call,bestHeight);
  const lastHeight = Math.min(bestHeight, ancestor.height + batchSize);
  const branch = [];
  for (let h=ancestor.height+1; h<=lastHeight; h+=4) {
    const heights = Array.from({length:Math.min(4, lastHeight-h+1)},(_,i)=>h+i);
    const batch = await Promise.allSettled(heights.map(async height => {
      const hash = requireHash(await call("chain_getBlockHash",height));
      const raw = await call("chain_getBlock",hash);
      if (headerHeight(raw?.block?.header) !== height) throw new Error("Block height changed during fetch.");
      const decoded = await decode(call, hash, raw);
      return {...decoded, hash, height, parentHash:requireHash(raw.block.header.parentHash)};
    }));
    for (const result of batch) {
      if (result.status === "rejected") throw result.reason;
      branch.push(result.value);
    }
  }
  const last = branch.at(-1) ?? ancestor;
  if (last.hash !== requireHash(await call("chain_getBlockHash",last.height))) throw new Error("Chain changed during indexing. Retrying.");
  // During a backfill below finality, require our end block to still be canonical
  // under the sampled final hash, rather than pinning a tentative replacement.
  if (last.height < finalizedHeight && requireHash(await call("chain_getBlockHash",finalizedHeight)) !== finalHash) {
    throw new Error("Finalized chain changed during indexing.");
  }
  if (branch.length || store.checkpoint().height !== Math.min(last.height, finalizedHeight)) {
    store.apply(ancestor,branch,{height:finalizedHeight,hash:finalHash});
  }
  store.lastChecked = Date.now(); store.syncError = null;
  return {caughtUp:last.height===bestHeight,height:last.height};
}
