// W7: a general v5 extrinsic (version byte 0x45) is not covered by any sample, so every decoder must refuse it whole:
// no signer, no call, no arguments, just "can't read this" with its hash and length.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readRegistry, encodeCall, decodeExtrinsic} from "./meta.mjs";
import {readBlock} from "./block.mjs";

const reg = readRegistry(readFileSync(new URL("./fixtures/testnet-metadata-spec504.hex", import.meta.url), "utf8").trim());
const hex = b => "0x" + [...b].map(x => x.toString(16).padStart(2, "0")).join("");
const call = encodeCall(reg, {pallet: "System", method: "remark", args: {remark: "0x01"}});
const wire = version => { const body = new Uint8Array([version, ...call]); return hex(new Uint8Array([body.length << 2, ...body])); };

test("a bare v4 (0x04) and a bare v5 (0x05) extrinsic still decode", () => {
  for (const v of [0x04, 0x05]) { const d = decodeExtrinsic(reg, wire(v)); assert.equal(d.call.pallet, "System"); assert.equal(d.signer, null); }
});
test("a general v5 extrinsic (0x45) is refused whole, not read as a bare one", () => {
  assert.throws(() => decodeExtrinsic(reg, wire(0x45)), /format|read/i);
});
test("any other version byte is refused too", () => {
  for (const v of [0x00, 0x01, 0x03, 0x06, 0x44, 0x46, 0x85, 0xc5, 0xff]) assert.throws(() => decodeExtrinsic(reg, wire(v)), /format|read/i, "version " + v.toString(16));
});
test("the block reader shows a 0x45 extrinsic as unreadable, with its hash and length and no signer, call or arguments", async () => {
  const x = wire(0x45), header = {number: "0x10", parentHash: "0x" + "00".repeat(32)};
  const rpc = async (m) => m === "chain_getBlockHash" ? "0x" + "11".repeat(32) : m === "chain_getBlock" ? {block: {header, extrinsics: [x]}} : null;
  const b = await readBlock(rpc, 16, async () => reg);
  const e = b.extrinsics[0];
  assert.equal(e.signer, null); assert.equal(e.call, null); assert.match(e.hash, /^0x[0-9a-f]{64}$/);
  assert.equal(b.skipped.length, 1); assert.equal(b.skipped[0].length, (x.length - 2) / 2);
});
test("the explained block carries the unreadable extrinsic's hash and length and no call", async () => {
  const { explainBlock } = await import("./block.mjs");
  const x = wire(0x45), header = {number: "0x10", parentHash: "0x" + "00".repeat(32)};
  const rpc = async (m) => m === "chain_getBlockHash" ? "0x" + "11".repeat(32) : m === "chain_getBlock" ? {block: {header, extrinsics: [x]}} : null;
  const e = explainBlock(await readBlock(rpc, 16, async () => reg), () => null).extrinsics[0];
  assert.equal(e.pallet, null); assert.equal(e.args, null); assert.equal(e.signer, null); assert.equal(e.length, (x.length - 2) / 2); assert.match(e.hash, /^0x[0-9a-f]{64}$/);
});
