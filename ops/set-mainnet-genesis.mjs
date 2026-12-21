// Launch-day helper: put the mainnet genesis hash into portal/config.mjs without pasting by hand.
//
//   node ops/set-mainnet-genesis.mjs --file mainnet-genesis.json [--endpoint wss://…] [--write]
//   node ops/set-mainnet-genesis.mjs --file rehearsal.json --rehearsal [--pubkey PEM --pubkey-fp HEX] [--endpoint wss://…]   (never writes)
//
// It refuses unless ALL of these hold (the same rules as Silt Wallet's signedGenesis.ts):
//   1. <file>.sig sits next to the file, is exactly 3,309 bytes, and is a valid ML-DSA-65 signature over the file's
//      exact bytes, made with the release key (checked with openssl, the way silt-launch.py signs and verifies);
//   2. the release public key's fingerprint (sha256 of its DER, as silt-launch.py computes it) is the pinned one;
//   3. the file is the one-line layout: format silt-mainnet-genesis-v1, chain silt-mainnet-v2, the nine keys in order;
//   4. genesis_hash is not v1_genesis_hash and not the old chain's hash;
//   5. the node at the endpoint reports the SAME hash for block 0 (chain_getBlockHash(0)).
// The file is read once; those bytes are copied to a private temp folder, verified there, and parsed from the same bytes.
// --write changes only the mainnet genesis line of portal/config.mjs. --rehearsal accepts the rehearsal's own format and
// key and can never write.
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

export const RELEASE_PUBKEY = "/Users/leehall/Documents/ChatGPT/silt-testnet/launch/mainnet/release-public.pem";
export const RELEASE_KEY_FP = "f0dc3f1501c613848a95a58f9f47e10e823f700362b638d9bd172ce37bac690f"; // sha256 of the DER public key
export const OPENSSL = "/opt/homebrew/bin/openssl";
export const OLD_CHAIN_GENESIS = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b";
const SIG_LEN = 3309, MAX_JSON = 2048, HASH = /^0x[0-9a-f]{64}$/;
const layout = (format, chain) => new RegExp(`^\\{"format":"${format}","sequence":([1-9]\\d{0,8}),"chain":"${chain}","genesis_hash":"(0x[0-9a-f]{64})","v1_genesis_hash":"(0x[0-9a-f]{64})","v1_height":([1-9]\\d{0,8}),"v1_block_400000_hash":"(0x[0-9a-f]{64})","export_sha256":"([0-9a-f]{64})","raw_spec_sha256":"[0-9a-f]{64}"\\}\\n$`);
const MAINNET = layout("silt-mainnet-genesis-v1", "silt-mainnet-v2");
const REHEARSAL = layout("silt-rehearsal-genesis-v1", "[a-z0-9][a-z0-9-]{0,40}"); // assumed: the mainnet layout under the rehearsal's format name

/** The public key's fingerprint as silt-launch.py computes it: sha256 of `openssl pkey -pubin -outform DER`. */
export const keyFingerprint = (pem, openssl = OPENSSL) => createHash("sha256").update(execFileSync(openssl, ["pkey", "-pubin", "-in", pem, "-outform", "DER"])).digest("hex");

/**
 * Verify, then read. `json` and `sig` are the bytes as read once from disk. Returns {sequence, genesis, v1Genesis, ...} or throws.
 */
export function readSignedGenesis({json, sig, pubkey = RELEASE_PUBKEY, expectedFp = RELEASE_KEY_FP, openssl = OPENSSL, rehearsal = false}) {
  if (json.length > MAX_JSON) throw new Error("the file is longer than 2048 bytes");
  if (sig.length !== SIG_LEN) throw new Error(`the signature is ${sig.length} bytes, not ${SIG_LEN}`);
  const fp = keyFingerprint(pubkey, openssl);
  if (fp !== expectedFp) throw new Error(`the public key's fingerprint is ${fp}, expected ${expectedFp}`);
  const dir = mkdtempSync(join(tmpdir(), "silt-genesis-"));
  try {
    chmodSync(dir, 0o700);
    writeFileSync(join(dir, "g.json"), json, {mode: 0o600}); writeFileSync(join(dir, "g.sig"), sig, {mode: 0o600});
    try { execFileSync(openssl, ["pkeyutl", "-verify", "-rawin", "-pubin", "-inkey", pubkey, "-in", join(dir, "g.json"), "-sigfile", join(dir, "g.sig")], {stdio: "pipe"}); }
    catch { throw new Error("the signature is not valid for these bytes"); }
  } finally { rmSync(dir, {recursive: true, force: true}); }
  const text = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(json);
  const m = (rehearsal ? REHEARSAL : MAINNET).exec(text);
  if (!m) throw new Error(`the file is not the ${rehearsal ? "rehearsal" : "mainnet"} one-line layout (nine keys in order, lower-case hex, newline at the end)`);
  const out = {sequence: Number(m[1]), genesis: m[2], v1Genesis: m[3], v1Height: Number(m[4]), v1Block: m[5], exportSha256: m[6]};
  if (out.genesis === out.v1Genesis) throw new Error("genesis_hash equals v1_genesis_hash: that is the old chain");
  if (out.genesis === OLD_CHAIN_GENESIS) throw new Error("genesis_hash is the old chain's hash");
  return out;
}

/** Pure: does the signed hash equal the node's block 0? */
export function checkGenesis({fileHash, nodeHash}) {
  if (!HASH.test(fileHash ?? "")) return {ok: false, reason: `the file's hash is not 0x + 64 lower-case hex: ${fileHash}`};
  if (!HASH.test(nodeHash ?? "")) return {ok: false, reason: `the node's block 0 hash is not 0x + 64 hex: ${nodeHash}`};
  if (fileHash === OLD_CHAIN_GENESIS || nodeHash === OLD_CHAIN_GENESIS) return {ok: false, reason: "that is the old chain's genesis hash"};
  if (fileHash !== nodeHash) return {ok: false, reason: `MISMATCH: signed file says ${fileHash}, node says ${nodeHash}`};
  return {ok: true};
}

/** Pure: replace the genesis value of one network in config.mjs text; throws unless exactly that line changes. */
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
  const has = n => process.argv.includes("--" + n);
  const fail = m => { console.error("set-mainnet-genesis: REFUSED: " + m); process.exit(1); };
  const rehearsal = has("rehearsal"), file = arg("file");
  if (!file) fail("--file is required");
  if (rehearsal && has("write")) fail("a rehearsal never writes the config");
  if (!rehearsal && (arg("pubkey") || arg("pubkey-fp") || arg("verify"))) fail("--pubkey, --pubkey-fp and --verify are only for --rehearsal; mainnet uses the pinned release key and fingerprint");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const cfgPath = join(root, "portal/config.mjs");
  const {NETWORKS} = await import(cfgPath);
  const endpoint = arg("endpoint") ?? NETWORKS.mainnet?.endpoint;
  if (!endpoint) fail("no endpoint (pass --endpoint)");
  const json = readFileSync(resolve(file)), sig = readFileSync(resolve(file).replace(/\.json$/, "") + ".sig"); // each read once
  let g;
  try { g = readSignedGenesis({json, sig, rehearsal, ...(rehearsal && arg("pubkey") ? {pubkey: arg("pubkey"), expectedFp: arg("pubkey-fp") ?? fail("--pubkey needs --pubkey-fp")} : {})}); }
  catch (e) { fail(e.message); }
  const nodeHash = await rpcOnce(endpoint, "chain_getBlockHash", [0]).catch(e => fail(e.message));
  const r = checkGenesis({fileHash: g.genesis, nodeHash});
  if (!r.ok) fail(r.reason);
  console.log(`ok   signature good (${rehearsal ? "rehearsal" : "release key " + RELEASE_KEY_FP.slice(0, 8) + "…"}), sequence ${g.sequence}; file and node agree on ${g.genesis} (node ${endpoint})`);
  if (has("write")) {
    writeFileSync(cfgPath, applyGenesis(readFileSync(cfgPath, "utf8"), "mainnet", g.genesis));
    console.log("wrote portal/config.mjs (mainnet.genesis); review with: git diff portal/config.mjs");
  } else console.log("dry run: nothing written" + (rehearsal ? "" : " (add --write)"));
}
