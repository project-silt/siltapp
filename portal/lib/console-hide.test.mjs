import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readRegistry} from "./meta.mjs";
import {listCalls} from "./console-form.mjs";
import {classify, isShown} from "./console-hide.mjs";

const file = JSON.parse(readFileSync(new URL("../../portal-next/src/console/hide-list.json", import.meta.url), "utf8"));
const calls = n => listCalls(readRegistry(readFileSync(new URL(`./fixtures/${n}.hex`, import.meta.url), "utf8").trim()));
const testnet = calls("testnet-metadata-spec504"), mainnet = calls("mainnet-metadata-spec508");
const clone = x => JSON.parse(JSON.stringify(x));

test("the reviewed file classifies every pallet and call of both networks", () => {
  for (const c of [testnet, mainnet]) { const r = classify(file, c); assert.deepEqual(r.unclassified, []); assert.deepEqual(r.overlaps, []); assert.ok(r.ok); }
});
test("a pallet that is not in the file fails the check (fail-closed)", () => {
  const f = clone(file); delete f.pallets.Seats;
  const r = classify(f, testnet); assert.equal(r.ok, false); assert.ok(r.unclassified.some(x => x.startsWith("Seats")));
});
test("a new call in a pallet with a closed list fails the check", () => {
  const added = [...testnet, {pallet: "OrderBook", method: "brand_new_call"}];
  const r = classify(file, added); assert.equal(r.ok, false); assert.deepEqual(r.unclassified, ["OrderBook.brand_new_call"]);
});
test("a new call in a pallet that is hidden except for a keep list stays hidden", () => {
  const added = [...testnet, {pallet: "Staking", method: "brand_new_call"}];
  const r = classify(file, added); assert.ok(r.ok); assert.equal(isShown(file, "Staking", "brand_new_call"), false);
});
test("a call named in both lists fails the check", () => {
  const f = clone(file); f.pallets.OrderBook.hide = ["place_offer"];
  assert.deepEqual(classify(f, testnet).overlaps, ["OrderBook.place_offer"]);
});
test("a pallet entry with neither keep nor hide:* is unclassified", () => {
  const f = clone(file); f.pallets.Sudo = {};
  assert.equal(classify(f, testnet).ok, false);
});
test("at run time only kept calls are shown; unknown pallets and calls are hidden", () => {
  assert.equal(isShown(file, "Staking", "bond"), true);
  assert.equal(isShown(file, "Staking", "force_unstake"), false);
  assert.equal(isShown(file, "Sudo", "sudo"), false);
  assert.equal(isShown(file, "Utility", "batch"), false);
  assert.equal(isShown(file, "NoSuchPallet", "x"), false);
  assert.equal(isShown(null, "Staking", "bond"), false);
  assert.equal(isShown({pallets: {A: {keep: "*"}}}, "A", "x"), false);   // keep "*" is not allowed: everything-kept must be listed
});
test("the dangerous families are hidden", () => {
  for (const [p, m] of [["Sudo", "sudo"], ["System", "set_code"], ["System", "kill_storage"], ["Balances", "force_transfer"], ["Balances", "burn"], ["Utility", "dispatch_as"], ["Proxy", "proxy"], ["Multisig", "as_multi"],
    ["SubtensorModule", "swap_coldkey"], ["SubtensorModule", "transfer_stake"], ["SubtensorModule", "transfer_alpha"], ["SubtensorModule", "burn_alpha"], ["SubtensorModule", "set_children"], ["SubtensorModule", "release_hotkey_ownership"],
    ["MevShield", "submit_encrypted"], ["AdminUtils", "sudo_set_default_take"], ["Staking", "force_new_era"], ["Staking", "set_staking_configs"], ["Session", "set_keys"], ["Session", "purge_keys"]]) assert.equal(isShown(file, p, m), false, `${p}.${m}`);
});
