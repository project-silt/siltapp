import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {checkGenesis, applyGenesis, readSignedGenesis, keyFingerprint, OPENSSL, OLD_CHAIN_GENESIS, RELEASE_KEY_FP} from "./set-mainnet-genesis.mjs";

// A throwaway ML-DSA-65 key made here for these tests; the release key is never touched.
const dir = mkdtempSync(join(tmpdir(), "silt-gen-test-"));
const sh = (...a) => execFileSync(OPENSSL, a, {stdio: "pipe"});
sh("genpkey", "-algorithm", "ML-DSA-65", "-out", join(dir, "k.pem"));
sh("pkey", "-in", join(dir, "k.pem"), "-pubout", "-out", join(dir, "pub.pem"));
sh("genpkey", "-algorithm", "ML-DSA-65", "-out", join(dir, "other.pem"));
const pub = join(dir, "pub.pem"), fp = keyFingerprint(pub);
const sign = (bytes, key = "k.pem") => { writeFileSync(join(dir, "m.json"), bytes); sh("pkeyutl", "-sign", "-rawin", "-inkey", join(dir, key), "-in", join(dir, "m.json"), "-out", join(dir, "m.sig")); return readFileSync(join(dir, "m.sig")); };

const A = "0x" + "ab".repeat(32), B = "0x" + "cd".repeat(32), H = "0x" + "ef".repeat(32);
const file = ({format = "silt-mainnet-genesis-v1", chain = "silt-mainnet-v2", genesis = A, v1 = B} = {}) => Buffer.from(`{"format":"${format}","sequence":1,"chain":"${chain}","genesis_hash":"${genesis}","v1_genesis_hash":"${v1}","v1_height":400100,"v1_block_400000_hash":"${H}","export_sha256":"${"11".repeat(32)}","raw_spec_sha256":"${"22".repeat(32)}"}\n`);
const read = (json, sig, extra = {}) => readSignedGenesis({json, sig, pubkey: pub, expectedFp: fp, ...extra});

test("a correctly signed mainnet file is read; fields come out in order", () => {
  const j = file(), g = read(j, sign(j));
  assert.equal(g.genesis, A); assert.equal(g.v1Genesis, B); assert.equal(g.sequence, 1);
});
test("the release key's fingerprint is pinned and matches the release public key on this Mac", () => {
  assert.equal(keyFingerprint("/Users/leehall/Documents/ChatGPT/silt-testnet/launch/mainnet/release-public.pem"), RELEASE_KEY_FP);
});
test("one changed byte, a signature from another key, a short signature, and a different expected fingerprint are all refused", () => {
  const j = file(), s = sign(j);
  assert.throws(() => read(Buffer.concat([j.subarray(0, 40), Buffer.from("X"), j.subarray(41)]), s), /not valid|layout/);
  assert.throws(() => read(j, sign(j, "other.pem")), /not valid/);
  assert.throws(() => read(j, s.subarray(0, 3000)), /3309/);
  assert.throws(() => read(j, s, {expectedFp: "00".repeat(32)}), /fingerprint/);
});
test("a signed file with the wrong layout is refused (reordered keys, extra key, no newline, upper-case hex, wrong chain/format)", () => {
  const good = file().toString();
  for (const bad of [
    good.replace('"sequence":1,"chain":"silt-mainnet-v2"', '"chain":"silt-mainnet-v2","sequence":1'),
    good.replace("}\n", ',"extra":1}\n'),
    good.replace("\n", ""),
    good.replace(A, A.toUpperCase().replace("0X", "0x")),
    file({chain: "silt-mainnet-v1"}).toString(),
    file({format: "silt-rehearsal-genesis-v1"}).toString(),
  ]) { const j = Buffer.from(bad); assert.throws(() => read(j, sign(j)), /layout/, bad.slice(0, 60)); }
});
test("genesis equal to v1_genesis_hash, or to the old chain's hash, is refused even when signed", () => {
  let j = file({genesis: A, v1: A}); assert.throws(() => read(j, sign(j)), /old chain/);
  j = file({genesis: OLD_CHAIN_GENESIS}); assert.throws(() => read(j, sign(j)), /old chain/);
});
test("node and file agreeing on the OLD chain's hash is refused", () => {
  assert.equal(checkGenesis({fileHash: OLD_CHAIN_GENESIS, nodeHash: OLD_CHAIN_GENESIS}).ok, false);
  assert.match(checkGenesis({fileHash: OLD_CHAIN_GENESIS, nodeHash: OLD_CHAIN_GENESIS}).reason, /old chain/);
});
test("same hash passes; different, short or missing are refused", () => {
  assert.equal(checkGenesis({fileHash: A, nodeHash: A}).ok, true);
  assert.match(checkGenesis({fileHash: A, nodeHash: B}).reason, /MISMATCH/);
  assert.equal(checkGenesis({fileHash: "0x12", nodeHash: "0x12"}).ok, false);
  assert.equal(checkGenesis({fileHash: A, nodeHash: undefined}).ok, false);
});
test("rehearsal format is read only with rehearsal on, and mainnet format not then", () => {
  const r = file({format: "silt-rehearsal-genesis-v1", chain: "silt-rehearsal-v2"});
  assert.equal(read(r, sign(r), {rehearsal: true}).genesis, A);
  assert.throws(() => read(r, sign(r)), /layout/);
  const m = file(); assert.throws(() => read(m, sign(m), {rehearsal: true}), /layout/);
});
test("applyGenesis changes only the mainnet genesis line", () => {
  const cfg = readFileSync(new URL("../portal/config.mjs", import.meta.url), "utf8");
  const out = applyGenesis(cfg, "mainnet", A);
  const diff = cfg.split("\n").map((l, i) => [l, out.split("\n")[i]]).filter(([a, b]) => a !== b);
  assert.equal(diff.length, 1);
  assert.match(diff[0][1], new RegExp(`genesis: "${A}"`));
  assert.ok(out.includes("0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"), "testnet untouched");
  assert.throws(() => applyGenesis(cfg, "nosuch", A));
});
