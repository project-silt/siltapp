// siltapp market indexer: follows a Silt v2 node's finalized blocks and serves read-only JSON for
// the portal: 24 h market stats, recent trades, candles, account activity and staking rewards.
// No keys, no writes to the chain. See indexer/README.md and ops/INDEXER.md.
//
//   SILTAPP_INDEX_RPC=http://127.0.0.1:9944 node indexer/server.mjs
import {createServer} from "node:http";
import {openStore} from "./store.mjs";
import {follow, httpRpc} from "./follow.mjs";
import {accountId, receivingAddress} from "../vendor/address.mjs";
import {Scale, storageKey, enc, twox64Concat} from "../portal/lib/scale.mjs";
import {createLogoCache} from "./logo.mjs";
import {createAccountsIndex} from "./accounts.mjs";

const INTERVALS = new Set([60, 300, 900, 3600, 14_400, 86_400]);
const MAX_CANDLES = 500;

// Normalizes an address to the indexer's form; null if it isn't a valid Silt address.
export function normalize(address) {
  try { return receivingAddress("0x" + accountId(address)); } catch { return null; }
}

export function createApi(store, {cacheMs = 2000, now = () => Date.now(), accounts = null} = {}) {
  const cache = new Map();
  const cached = (key, f) => {
    const hit = cache.get(key);
    if (hit && now() - hit.at < cacheMs) return hit.value;
    const value = f(); cache.set(key, {value, at: now()});
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    return value;
  };
  const chainNow = () => Number(store.meta("time") ?? 0);
  const int = (v, def, lo, hi) => { const n = v === null ? def : Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };

  // Returns [status, body].
  return function handle(path, query) {
    const parts = path.split("/").filter(Boolean);
    if (parts[0] !== "v1") return [404, {error: "Not found."}];
    const [, what, arg] = parts;
    if (what === "status" && !arg) return [200, {height: Number(store.meta("height") ?? 0), finalized: Number(store.meta("finalized") ?? 0), time: chainNow(), genesis: store.meta("genesis"),
      from: Number(store.meta("from") ?? 1), error: store.meta("error") || null, skipped: Number(store.meta("skipped") ?? 0)}]; // `from`: the first block indexed (1 = the whole chain); `error`: why it is stalled, if it is
    if (what === "markets" && !arg) return [200, cached("markets", () => store.markets(chainNow()))];
    if (what === "trades" || what === "candles") {
      const netuid = int(arg, null, 0, 65535);
      if (netuid === null) return [400, {error: "Bad subnet number."}];
      if (what === "trades") {
        const limit = int(query.get("limit"), 50, 1, 500);
        if (limit === null) return [400, {error: "limit is 1 to 500."}];
        return [200, cached(`t${netuid}:${limit}`, () => store.trades(netuid, limit))];
      }
      const interval = int(query.get("interval"), 3600, 60, 86_400);
      if (!INTERVALS.has(interval)) return [400, {error: "interval is one of " + [...INTERVALS].join(", ") + " seconds."}];
      return [200, cached(`c${netuid}:${interval}`, () => store.candles(netuid, interval, chainNow() - interval * 1000 * MAX_CANDLES))];
    }
    if (what === "accounts" && !arg) {
      // Every account that holds SILT, largest first, 50 a page, from an in-memory list the indexer re-reads every few minutes.
      const address = query.get("address");
      if (address !== null) { // one account's row (roles and balances) from the same snapshot, for the Account page's icons
        const account = address.length <= 400 ? normalize(address) : null; // a valid 5… address (the portal turns a pasted silt_ into 5… first)
        if (!account) return [400, {error: "address is a Silt address."}];
        const one = accounts?.one(account);
        return one ? [200, one] : [503, {error: "The accounts list is still being read. Try again in a minute."}];
      }
      const page = int(query.get("page"), 1, 1, 100_000);
      if (page === null) return [400, {error: "page is a number from 1."}];
      const body = accounts?.page(page);
      return body ? [200, body] : [503, {error: "The accounts list is still being read. Try again in a minute."}];
    }
    if (what === "network" && !arg) return [200, cached("network", () => store.network(chainNow(), int(query.get("days"), 90, 1, 400) ?? 90))];
    if (what === "subnet" && parts[3] === "changes") {
      const netuid = int(arg, null, 0, 65535);
      return netuid === null ? [400, {error: "Bad subnet number."}] : [200, cached("ch" + netuid, () => ({changes: store.changes(netuid)}))];
    }
    if (what === "tx") {
      if (!/^0x[0-9a-f]{64}$/.test(arg ?? "")) return [400, {error: "A transaction hash is 0x and 64 hex digits."}];
      const t = cached("x" + arg, () => store.tx(arg));
      return [200, t]; // null when not indexed (not a 404: the portal asks about any 0x hash)
    }
    if (what === "activity" || what === "rewards") {
      const account = normalize(arg ?? "");
      if (!account) return [400, {error: "Not a Silt address."}];
      return [200, what === "activity" ? cached("a" + account, () => store.activity(account, 100)) : cached("r" + account, () => store.rewards(account, 84))];
    }
    return [404, {error: "Not found."}];
  };
}

// A subnet's logo, from the checked cache: the image itself with a fixed type, or 404 (the portal then shows a letter).
async function sendLogo(req, res, headers, logos, netuid) {
  const found = logos && netuid <= 65535 ? await logos(netuid).catch(() => null) : null;
  if (!found) { res.writeHead(404, headers); return res.end(JSON.stringify({error: "No logo."})); }
  res.writeHead(200, {...headers, "content-type": found.type, "content-length": found.bytes.length, "cache-control": "public, max-age=600", "content-security-policy": "default-src 'none'; sandbox", "cross-origin-resource-policy": "cross-origin"});
  res.end(req.method === "HEAD" ? undefined : found.bytes);
}

export function serve(store, {host = "127.0.0.1", port = 8798, prefix = "", logos = null, accounts = null} = {}) {
  const handle = createApi(store, {accounts});
  const server = createServer((req, res) => {
    const headers = {"content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=2",
      "x-content-type-options": "nosniff"};
    if (req.method === "OPTIONS") { res.writeHead(204, {...headers, "access-control-allow-methods": "GET", "access-control-max-age": "86400"}); return res.end(); }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, headers); return res.end(JSON.stringify({error: "GET only."})); }
    let status, body;
    try {
      const url = new URL(req.url, "http://x");
      const path = prefix && url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : url.pathname;
      const logo = path.match(/^\/v1\/subnet-logo\/(\d{1,5})$/);
      if (logo) return sendLogo(req, res, headers, logos, Number(logo[1]));
      [status, body] = handle(path, url.searchParams);
    } catch (e) { status = 500; body = {error: "Index error."}; console.error(e); }
    res.writeHead(status, headers); res.end(req.method === "HEAD" ? undefined : JSON.stringify(body));
  });
  server.requestTimeout = 10_000; server.headersTimeout = 5_000; server.maxRequestsPerSocket = 100;
  return new Promise(r => server.listen(port, host, () => r(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const env = process.env;
  const store = openStore(env.SILTAPP_INDEX_DB ?? "indexer.sqlite", {log: m => console.log(new Date().toISOString(), m)});
  const rpc = httpRpc(env.SILTAPP_INDEX_RPC ?? "http://127.0.0.1:9944");
  const accounts = createAccountsIndex({rpc, everyMs: Number(env.SILTAPP_INDEX_ACCOUNTS_MS ?? 300_000), log: m => console.log(new Date().toISOString(), m)});
  accounts.start();
  const server = await serve(store, {host: env.SILTAPP_INDEX_HOST ?? "127.0.0.1", port: Number(env.SILTAPP_INDEX_PORT ?? 8798), prefix: env.SILTAPP_INDEX_PREFIX ?? "", logos: createLogoCache({rpc}), accounts});
  const ctl = new AbortController();
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { ctl.abort(); accounts.stop(); server.close(); store.close(); process.exit(0); });
  let last = 0, snapping = false;
  // About once an hour of chain time: total supply and total staked (the active era's), for the network charts.
  const snapshot = async h => {
    const t = Number(store.meta("time") ?? 0);
    const tip = Number(store.meta("finalized") ?? 0);
    if (snapping || !t || !tip || h < tip - 50 || !store.snapshotDue(t)) return; // only at the tip: never while catching up through history
    snapping = true;
    try {
      const num = w => { if (!w) return 0n; const r = new Scale(w); return r.rest >= 16 ? r.u128() : r.u64(); };
      const era = new Scale(await rpc("state_getStorage", [storageKey("Staking", "ActiveEra")])).u32();
      const [issuance, staked] = await Promise.all([rpc("state_getStorage", [storageKey("Balances", "TotalIssuance")]),
        rpc("state_getStorage", [storageKey("Staking", "ErasTotalStake", [twox64Concat, enc.u32(era)])])]);
      store.addSnapshot(t, h, num(issuance), num(staked));
    } catch (e) { console.log(new Date().toISOString(), "snapshot failed: " + e.message); }
    finally { snapping = false; }
  };
  console.log(`siltapp indexer on http://${server.address().address}:${server.address().port}/v1/`);
  await follow({rpc, store, from: Number(env.SILTAPP_INDEX_FROM ?? 1), behind: Number(env.SILTAPP_INDEX_BEHIND ?? 0), genesis: env.SILTAPP_INDEX_GENESIS ?? null, signal: ctl.signal, prefetch: Number(env.SILTAPP_INDEX_PREFETCH ?? 8),
    log: m => console.log(new Date().toISOString(), m),
    onBlock: h => { snapshot(h); if (h - last >= 1000) { last = h; console.log(new Date().toISOString(), "indexed", h); } }});
}
