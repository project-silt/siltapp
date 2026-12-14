// Launch-day helper: put the mainnet genesis hash into portal/config.mjs without pasting by hand.
// It refuses unless (1) the signature check you name succeeds, (2) the file's hash is 32 bytes of hex, and
// (3) the node at the endpoint reports the SAME hash for block 0 (chain_getBlockHash(0)).
//
//   node ops/set-mainnet-genesis.mjs --file mainnet-genesis.json --verify 'COMMAND' [--field genesisHash] [--endpoint wss://…] [--network mainnet] [--write]
//
//   --verify  a shell command that exits 0 only if the file's signature is good; the file path is passed as $1
//             (for example: --verify 'minisign -Vm "$1" -p release.pub'). Required: there is no unsigned mode.
//   --field   the JSON key holding the hash (default genesisHash; dotted paths like chain.genesis work)
//   --endpoint defaults to the network's endpoint in portal/config.mjs
//   --write   edit portal/config.mjs (only that network's genesis line); without it nothing is changed
// Do NOT take the hash from silt-testnet/launch/mainnet.json (W7: it looks like the old chain's).
import {execFileSync} from "node:child_process";
import {readFileSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const HASH = /^0x[0-9a-f]{64}$/;

/** Pure: does the signed file's hash equal the node's block 0? Returns {ok, reason}. */
export function checkGenesis({fileHash, nodeHash}) {
  if (!HASH.test(fileHash ?? "")) return {ok: false, reason: `the file's hash is not 0x + 64 lower-case hex: ${fileHash}`};
  if (!HASH.test(nodeHash ?? "")) return {ok: false, reason: `the node's block 0 hash is not 0x + 64 hex: ${nodeHash}`};
  if (fileHash !== nodeHash) return {ok: false, reason: `MISMATCH: signed file says ${fileHash}, node says ${nodeHash}`};
  return {ok: true};
}

/** Pure: replace the genesis value of one network in config.mjs text; throws unless exactly one line changes. */
export function applyGenesis(text, network, hash) {
  const start = text.indexOf(`  ${network}: Object.freeze({`);
  if (start < 0) throw new Error(`network ${network} not found in config.mjs`);
  const end = text.indexOf("  }),", start);
  const block = text.slice(start, end);
  const re = /^(\s*genesis: )(?:"[^"]*"|null)/m;
  if (!re.test(block)) throw new Error(`no genesis line in the ${network} block`);
  return text.slice(0, start) + block.replace(re, `$1"${hash}"`) + text.slice(end);
}

const rpcOnce = (endpoint, method, params) => new Promise((res, rej) => {
  const ws = new WebSocket(endpoint), t = setTimeout(() => { try { ws.close(); } catch {} rej(new Error("node did not answer in 15 s")); }, 15000);
  ws.onopen = () => ws.send(JSON.stringify({jsonrpc: "2.0", id: 1, method, params}));
  ws.onmessage = e => { clearTimeout(t); ws.close(); const m = JSON.parse(e.data); m.error ? rej(new Error(m.error.message)) : res(m.result); };
  ws.onerror = () => { clearTimeout(t); rej(new Error("cannot reach " + endpoint)); };
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = n => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : null; };
  const fail = m => { console.error("set-mainnet-genesis: REFUSED: " + m); process.exit(1); };
  const file = arg("file"), verify = arg("verify"), network = arg("network") ?? "mainnet", field = arg("field") ?? "genesisHash";
  if (!file || !verify) fail("--file and --verify are both required (no unsigned mode)");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const cfgPath = join(root, "portal/config.mjs");
  const {NETWORKS} = await import(cfgPath);
  const endpoint = arg("endpoint") ?? NETWORKS[network]?.endpoint;
  if (!endpoint) fail(`no endpoint for ${network}`);
  try { execFileSync("sh", ["-c", verify, "verify", resolve(file)], {stdio: "inherit"}); } catch { fail("the signature check failed"); }
  const fileHash = field.split(".").reduce((o, k) => o?.[k], JSON.parse(readFileSync(file, "utf8")));
  const nodeHash = await rpcOnce(endpoint, "chain_getBlockHash", [0]).catch(e => fail(e.message));
  const r = checkGenesis({fileHash, nodeHash});
  if (!r.ok) fail(r.reason);
  console.log(`ok   signature good; file and node agree on ${fileHash} (node ${endpoint})`);
  if (arg("write") !== null || process.argv.includes("--write")) {
    const before = readFileSync(cfgPath, "utf8"), after = applyGenesis(before, network, fileHash);
    writeFileSync(cfgPath, after);
    console.log(`wrote portal/config.mjs (${network}.genesis); review with: git diff portal/config.mjs`);
  } else console.log("dry run: nothing written (add --write)");
}
