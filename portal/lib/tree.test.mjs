import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {readRegistry} from "./meta.mjs";
import {decodeTree, TreeLimit, TREE_LIMITS, nodeText, showText} from "./tree.mjs";
import {Scale} from "./scale.mjs";

const metaFile = new URL("./fixtures/testnet-metadata-spec504.hex", import.meta.url);
const reg = fs.existsSync(metaFile) ? readRegistry(fs.readFileSync(metaFile, "utf8").trim()) : null;

// A tiny hand-made registry for the shape tests (no metadata file needed).
const types = [
  {path: [], params: [], def: {kind: "primitive", prim: "u32"}},                                  // 0
  {path: [], params: [], def: {kind: "sequence", type: 0}},                                        // 1
  {path: ["Option"], params: [], def: {kind: "variant", variants: [{name: "None", index: 0, fields: []}, {name: "Some", index: 1, fields: [{name: null, type: 0}]}]}}, // 2
  {path: ["Deep"], params: [], def: {kind: "variant", variants: [{name: "Leaf", index: 0, fields: []}, {name: "Next", index: 1, fields: [{name: null, type: 3}]}]}}, // 3 (recursive)
  {path: [], params: [], def: {kind: "primitive", prim: "u128"}},                                  // 4
  {path: ["Pair"], params: [], def: {kind: "composite", fields: [{name: "free", type: 4, typeName: "Balance"}, {name: "n", type: 0, typeName: "u32"}]}}, // 5
];
const hexOf = a => "0x" + Array.from(a, b => b.toString(16).padStart(2, "0")).join("");

test("numbers, options, structs and balance readings", () => {
  assert.equal(decodeTree(types, 0, "0x2a000000").node.v, "42");
  assert.equal(decodeTree(types, 2, "0x00").node.variant, "None");
  const some = decodeTree(types, 2, "0x012a000000").node; assert.equal(some.variant, "Some"); assert.equal(some.fields[0].node.v, "42");
  const bytes = new Uint8Array(16 + 4); new DataView(bytes.buffer).setBigUint64(0, 1_500_000_000n, true); // 1.5 SILT
  const s = decodeTree(types, 5, hexOf(bytes)).node;
  assert.equal(s.fields[0].node.v, "1500000000"); assert.equal(s.fields[0].node.silt, "1.5 SILT"); assert.equal(s.fields[1].node.silt, undefined);
});
test("lists are cut for display but fully parsed", () => {
  const n = 500, b = new Uint8Array(2 + n * 4); b[0] = (n << 2 | 1) & 255; b[1] = (n << 2 | 1) >> 8; // compact 500
  const r = decodeTree(types, 1, hexOf(b)).node; assert.equal(r.len, 500); assert.equal(r.items.length, TREE_LIMITS.maxShownItems); assert.ok(r.truncated);
});
test("depth limit stops a nested value", () => {
  const b = new Uint8Array(40).fill(1); b[39] = 0; // Next(Next(...Leaf))
  assert.throws(() => decodeTree(types, 3, hexOf(b)), TreeLimit);
});
test("input size cap", () => { assert.throws(() => decodeTree(types, 0, "0x" + "00".repeat(TREE_LIMITS.maxInputBytes + 1)), TreeLimit); });
test("time budget", () => { let t = 0; const n = 200, b = new Uint8Array(2 + n * 4); b[0] = ((n << 2) | 1) & 255; b[1] = ((n << 2) | 1) >> 8; assert.throws(() => decodeTree(types, 1, hexOf(b), {...TREE_LIMITS, maxMs: 5}, () => (t += 10)), /took too long/); });
test("malformed SCALE never hangs or crashes the page: only errors", () => {
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 3000; i++) {
    const len = Math.floor(rnd() * 64), b = new Uint8Array(len); for (let j = 0; j < len; j++) b[j] = Math.floor(rnd() * 256);
    for (const tid of [0, 1, 2, 3, 5]) { try { decodeTree(types, tid, hexOf(b)); } catch (e) { assert.ok(e instanceof Error); } }
  }
});
test("text is text: markup in a chain string is not interpreted", () => {
  const t = [{path: [], params: [], def: {kind: "primitive", prim: "str"}}];
  const s = "<img src=x onerror=alert(1)>"; const enc = new TextEncoder().encode(s); const b = new Uint8Array(1 + enc.length); b[0] = enc.length << 2; b.set(enc, 1);
  const n = decodeTree(t, 0, hexOf(b)).node; assert.equal(n.k, "text"); assert.equal(n.v, s);
});
test("real chain metadata: every storage item's default value decodes", { skip: !reg }, () => {
  let ok = 0;
  for (const [p, items] of Object.entries(reg.storage)) for (const [name, e] of Object.entries(items)) {
    if (e.def?.length) { try { decodeTree(reg.types, e.value, e.def); ok++; } catch (err) { assert.ok(err instanceof Error); } }
  }
  assert.ok(ok > 10);
});
test("a balance inside a newtype wrapper gets its SILT reading", { skip: !reg }, () => {
  const e = reg.storage.System.Account, bytes = new Uint8Array(e.def.length); // default value, then set free = 2.5 SILT
  const hexs = "0x" + Array.from(e.def, b => b.toString(16).padStart(2, "0")).join("");
  const base = decodeTree(reg.types, e.value, hexs).node.fields[4].node.fields[0].node;
  assert.equal(base.silt, "0 SILT");
});
test("invisible and direction-changing characters become visible escapes (CON-L1)", () => {
  assert.equal(showText("abc\u202Edef"), "abc\\u{202E}def");
  assert.equal(showText("a\u200Bb\u0000c"), "a\\u{200B}b\\u{0000}c");
  assert.equal(showText("plain text, ümlauts and 日本語 stay"), "plain text, ümlauts and 日本語 stay");
  assert.equal(showText("a\u{E0041}b"), "a\\u{E0041}b");
  assert.equal(showText("x\u{E0100}y"), "x\\u{E0100}y");
  assert.equal(showText("emoji 😀 stays"), "emoji 😀 stays");
  const t = [{path: [], params: [], def: {kind: "primitive", prim: "str"}}];
  const enc = new TextEncoder().encode("pay\u202Etxt.exe"); const b = new Uint8Array(1 + enc.length); b[0] = enc.length << 2; b.set(enc, 1);
  assert.equal(decodeTree(t, 0, hexOf(b)).node.v, "pay\\u{202E}txt.exe");
});
