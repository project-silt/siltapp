import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readRegistry, encodeCall} from "./meta.mjs";
import {listCalls, blankCall, buildCall, blankVariant, finish, shape} from "./console-form.mjs";

const reg = readRegistry(readFileSync(new URL("./fixtures/testnet-metadata-spec504.hex", import.meta.url), "utf8").trim());
const calls = listCalls(reg), find = (p, m) => calls.find(c => c.pallet === p && c.method === m);
const ACCT = "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7";

test("every call in the runtime has a starting form without throwing", () => {
  assert.ok(calls.length > 100);
  for (const c of calls) blankCall(reg, c);
});
test("integers: numbers up to u32, decimal strings above, range checked", () => {
  const c = find("OrderBook", "cancel_offer"); assert.ok(c);
  const f = c.fields[0];
  assert.equal(typeof finish(reg.types, f.type, "7", reg.call), reg.types[f.type].def.prim === "u64" ? "string" : "number");
  assert.throws(() => finish(reg.types, f.type, "-1", reg.call), /whole number/);
  assert.throws(() => finish(reg.types, f.type, "1.5", reg.call), /whole number/);
  assert.throws(() => finish(reg.types, f.type, "", reg.call), /enter a number/);
  assert.throws(() => finish(reg.types, f.type, "9".repeat(40), reg.call), /between/);
});
test("a call with an amount, an enum, an option and a price builds the same bytes as encodeCall on hand-written arguments", () => {
  const c = find("OrderBook", "place_offer"); assert.ok(c);
  const drafts = blankCall(reg, c); const names = c.fields.map(f => f.name);
  const set = (n, v) => { drafts[names.indexOf(n)] = v; };
  set("netuid", "1"); set("amount", "1000000000");
  const side = shape(reg.types, c.fields[names.indexOf("side")].type, reg.call); assert.equal(side.k, "enum");
  set("side", blankVariant(reg.types, c.fields[names.indexOf("side")].type, reg.call, side.variants.findIndex(v => v.name === "Sell")));
  const price = drafts[names.indexOf("price")]; assert.ok(Array.isArray(price)); price[0] = "3"; price[1] = "2";
  const built = buildCall(reg, c, drafts);
  assert.equal(built.args.side, "Sell"); assert.equal(built.args.amount, "1000000000"); assert.equal(built.args.stake_to, null);
  assert.deepEqual(built.args.price, {n: 3, d: 2});
  const hand = encodeCall(reg, {pallet: "OrderBook", method: "place_offer", args: {...built.args}});
  assert.deepEqual(built.bytes, hand); assert.ok(built.bytes.length > 4);
});
test("accounts are carried as typed and a bad address is refused by the encoder", () => {
  const c = find("Balances", "transfer_keep_alive"); assert.ok(c);
  const d = blankCall(reg, c); d[0] = ACCT; d[1] = "5";
  assert.equal(buildCall(reg, c, d).args.dest, ACCT);
  d[0] = "not an address"; assert.throws(() => buildCall(reg, c, d));
  d[0] = ""; assert.throws(() => buildCall(reg, c, d), /Silt address/);
});
test("a call inside a call is not offered", () => {
  const c = find("Utility", "batch"); assert.ok(c);
  const d = blankCall(reg, c); assert.deepEqual(d[0], []);          // an empty list is fine
  const item = reg.types[c.fields[0].type].def.type; assert.equal(shape(reg.types, item, reg.call).k, "unsupported");
  assert.throws(() => finish(reg.types, item, {unsupported: "x"}, reg.call), /call inside a call/);
});
test("bytes need hex, or text which is turned into hex", () => {
  const c = calls.find(c => c.fields.some(f => shape(reg.types, f.type, reg.call).k === "bytes")); assert.ok(c, "a call with a byte-string argument");
  const i = c.fields.findIndex(f => shape(reg.types, f.type, reg.call).k === "bytes"), id = c.fields[i].type;
  assert.throws(() => finish(reg.types, id, {mode: "hex", text: "hello"}, reg.call), /hex/);
  const sh = shape(reg.types, id, reg.call);
  if (sh.len === undefined) assert.equal(finish(reg.types, id, {mode: "text", text: "hi"}, reg.call), "0x6869");
});

// W7 CON-X2: a compact keeps its inner width, so a Compact<u32> of 2^32 is refused (the encoder would wrap it silently).
test("compact numbers are range-checked with their inner width", () => {
  const types = [{path: [], def: {kind: "primitive", prim: "u32"}}, {path: [], def: {kind: "compact", type: 0}}, {path: [], def: {kind: "primitive", prim: "u16"}}, {path: [], def: {kind: "compact", type: 2}}, {path: [], def: {kind: "primitive", prim: "u128"}}, {path: [], def: {kind: "compact", type: 4}}];
  assert.equal(finish(types, 1, "4294967295", -1), "4294967295");
  assert.throws(() => finish(types, 1, "4294967296", -1), /between/);
  assert.throws(() => finish(types, 3, "65536", -1), /between/);
  assert.equal(finish(types, 3, "65535", -1), "65535");
  assert.equal(finish(types, 5, (2n ** 128n - 1n).toString(), -1), (2n ** 128n - 1n).toString());
  assert.throws(() => finish(types, 5, (2n ** 128n).toString(), -1), /between/);
});
// W7 CON-X1: only SILT types get a SILT reading; alpha types are marked alpha; plain numbers have no unit.
test("the unit of an amount comes from its type, not its name", () => {
  const unit = (p, m, f) => { const c = find(p, m), x = c.fields.find(y => y.name === f); assert.ok(x, `${p}.${m}.${f}`); return shape(reg.types, x.type, reg.call).unit; };
  assert.equal(unit("Balances", "transfer_allow_death", "value"), "silt");
  assert.equal(unit("Balances", "force_unreserve", "amount"), "silt");
  assert.equal(unit("SubtensorModule", "move_stake", "alpha_amount"), "alpha");
  assert.equal(unit("SubtensorModule", "sudo_set_voting_power_ema_alpha", "alpha"), undefined);
  assert.equal(unit("MevShield", "set_max_pending_extrinsics_number", "value"), undefined);
});
