import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {checkGenesis, applyGenesis} from "./set-mainnet-genesis.mjs";

const A = "0x" + "ab".repeat(32), B = "0x" + "cd".repeat(32);
test("same hash passes; a different one, a short one and a missing one are refused", () => {
  assert.equal(checkGenesis({fileHash: A, nodeHash: A}).ok, true);
  assert.match(checkGenesis({fileHash: A, nodeHash: B}).reason, /MISMATCH/);
  assert.equal(checkGenesis({fileHash: "0x12", nodeHash: "0x12"}).ok, false);
  assert.equal(checkGenesis({fileHash: A, nodeHash: undefined}).ok, false);
  assert.equal(checkGenesis({fileHash: A.toUpperCase().replace("0X", "0x"), nodeHash: A}).ok, false);
});
test("applyGenesis changes only the named network's genesis line", () => {
  const cfg = readFileSync(new URL("../portal/config.mjs", import.meta.url), "utf8");
  const out = applyGenesis(cfg, "mainnet", A);
  const diff = cfg.split("\n").map((l, i) => [l, out.split("\n")[i]]).filter(([a, b]) => a !== b);
  assert.equal(diff.length, 1);
  assert.match(diff[0][1], new RegExp(`genesis: "${A}"`));
  assert.ok(out.includes("0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"), "testnet untouched");
  assert.throws(() => applyGenesis(cfg, "nosuch", A));
});
