import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {readRegistry} from "./meta.mjs";
import {storageKeyFor, decodeKey, keyTypes, encodeKeyInput, keyInputKind, listable, itemPrefix, hashWith} from "./console-state.mjs";
import {hex} from "./scale.mjs";
import {decodeTree} from "./tree.mjs";
import {receivingAddress, accountId} from "../../vendor/address.mjs";

const reg = readRegistry(fs.readFileSync(new URL("./fixtures/testnet-metadata-spec504.hex", import.meta.url), "utf8").trim());
const ACCT = "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7";

test("System.Account prefix is the well-known one", () => {
  assert.equal(itemPrefix(reg, "System", "Account"), "0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9");
});
test("a key built from an address decodes back to the same address", () => {
  const {key, complete} = storageKeyFor(reg, "System", "Account", [ACCT]); assert.ok(complete);
  const parts = decodeKey(reg, "System", "Account", key);
  assert.equal(parts[0].k, "account"); assert.equal(parts[0].v, ACCT);
});
test("bad inputs give plain-words errors", () => {
  assert.throws(() => storageKeyFor(reg, "System", "Account", ["hello"]), /Silt address/);
  assert.throws(() => storageKeyFor(reg, "System", "Account", [""]), /Fill in/);
});
test("every storage item's key types and input kinds are readable", () => {
  let n = 0;
  for (const [p, items] of Object.entries(reg.storage)) for (const [name, e] of Object.entries(items)) { const kt = keyTypes(reg, e); for (const t of kt) keyInputKind(reg.types, t); n++; }
  assert.ok(n > 100);
});
test("hashers: known vectors", () => {
  assert.equal(hex(hashWith(6, Uint8Array.of(1, 2))), "0x0102");
  assert.equal(hashWith(5, Uint8Array.of(1)).length, 9);
  assert.equal(hashWith(4, Uint8Array.of(1)).length, 32);
  assert.equal(hashWith(3, Uint8Array.of(1)).length, 16);
  assert.ok(listable([2, 5, 6]) && !listable([0]));
});
test("integer keys", () => {
  const u = reg.pallets.find(p => p.name === "SubtensorModule"); assert.ok(u);
  const e = Object.entries(reg.storage.SubtensorModule).find(([, x]) => x.hashers.length === 1 && x.hashers[0] === 5 && keyInputKind(reg.types, x.key).kind === "uint"); assert.ok(e);
  const {key} = storageKeyFor(reg, "SubtensorModule", e[0], ["7"]);
  assert.equal(decodeKey(reg, "SubtensorModule", e[0], key)[0].v, "7");
  assert.throws(() => encodeKeyInput(reg.types, e[1].key, "-1"), /whole number/);
});
