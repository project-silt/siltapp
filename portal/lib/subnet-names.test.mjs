// W7's cases for subnet tickers and names (TK-1 to TK-5), as in Silt Wallet's reads.test.ts.
import {test} from "node:test";
import assert from "node:assert/strict";
import {cleanValidatorName, tickerOf, cleanSubnetName, dropSharedTickers, subnetLetter} from "./subnet-names.mjs";

test("a ticker is what the owner put in the identity", () => {
  assert.equal(tickerOf("ticker=ORCA"), "ORCA");
  assert.equal(tickerOf("team=x; ticker=orca, more"), "ORCA");
});
test("a ticker that could mislead is refused (TK-1)", () => {
  const bad = "SILT silt SILT2 S1LT SILTY ALPHA ALPHA1 ALPHAX SN2 sn44 SN1O SNIO SN 1000 E9 0RCA A USDT " +
    "BITCOIN TETHER ETHEREUM TAO BTC ETH USDC DOT SOL BNB XRP DAI TOOLONGATICKER BY_TE BYTÉ";
  for (const t of bad.split(" ")) assert.equal(tickerOf(`ticker=${t}`), null, t);
  for (const t of ["", "ORCA", "ticker="]) assert.equal(tickerOf(t), null, t);
});
test("a ticker two subnets claim is nobody's", () => {
  const list = dropSharedTickers([{netuid: 1, ticker: "BYTE"}, {netuid: 2, ticker: "ORCA"}, {netuid: 3, ticker: "BYTE"}, {netuid: 4, ticker: null}]);
  assert.deepEqual(list.map(s => s.ticker), [null, "ORCA", null, null]);
});
test("a name can't carry a subnet number (TK-2, TK-3, TK-5)", () => {
  for (const bad of ["ORCA · SN2", "ORCA SN2", "ORCA•sn 2", "ORCA (SN2)", "ORCA | SN-2", "ORCA · ＳＮ２",
    "ORCA SN SN9 2", "ORCA SN SN SN9 2 2", "ORCA · ЅN2", "ORCA · SΝ2", "ORCA Subnet 2", "ORCA netuid 2", "ORCA (subnet 12)"])
    assert.equal(cleanSubnetName(bad), "ORCA", bad);
  assert.equal(cleanSubnetName("Cast A SN4"), "Cast A");
  assert.equal(cleanSubnetName("SN2"), undefined);
  assert.equal(cleanSubnetName("A · B"), "A - B");
});
test("a name has no invisible or direction characters", () => {
  assert.equal(cleanSubnetName("OR​CA‮⁦ \u0007testㅤ"), "ORCA test");
  assert.equal(cleanSubnetName("ORCA S​N2"), "ORCA");
  assert.equal(cleanSubnetName("‮​"), undefined);
});
test("a name can't be SILT or a known coin, in look-alike letters too (TK-4, TK-5)", () => {
  for (const bad of ["SILT", "silt", "USDT", "Bitcoin", "T.A.O", "USDT · SN2", "SІLT", "ЅILT", "US\u0000DT", "UЅDT", "ТAO"])
    assert.equal(cleanSubnetName(bad), undefined, bad);
  assert.equal(cleanSubnetName("Bitcoin miners"), "Bitcoin miners");
});
test("ordinary names are kept", () => {
  for (const ok of ["ORCA test subnet", "Crypto-42", "Données", "数据"]) assert.equal(cleanSubnetName(ok), ok);
});
test("the icon letter", () => {
  assert.equal(subnetLetter({ticker: "FERN"}), "F");
  assert.equal(subnetLetter({ticker: null, name: "Cast C"}), "C");
  assert.equal(subnetLetter({ticker: null, name: ""}), "#");
});

test("takes out a number behind a word in look-alike letters (W7, TK-6)", async () => {
  const {cleanSubnetName} = await import("./subnet-names.mjs");
  const assert = (await import("node:assert/strict")).default;
  for (const bad of ["ORCA Subnеt 2", "ORCA (Ѕubnet 2)", "ORCA ѕυЬпeт-7", "ORCA netuіd 3", "ORCA nеtuiԁ 3"])
    assert.equal(cleanSubnetName(bad), "ORCA", bad);
  assert.equal(cleanSubnetName("Subnеt 2"), undefined);
  for (const ok of ["Subnet builders", "Подсеть 2", "Planet 9"]) assert.equal(cleanSubnetName(ok), ok);
});

test("validator names: invisible, direction and control characters go; one line; 32 letters; SILT and coins are refused (SA-19)", () => {
  assert.equal(cleanValidatorName("  Quarry\u200B Node\u202E  "), "Quarry Node");
  assert.equal(cleanValidatorName("Silt\nOne"), "Silt One");
  assert.equal(cleanValidatorName("\u200B\u202E "), undefined);
  assert.equal(cleanValidatorName("x".repeat(60)).length, 32);
  assert.equal(cleanValidatorName("SILT"), undefined);
  assert.equal(cleanValidatorName("ѕіlt"), undefined, "look-alike letters");
  assert.equal(cleanValidatorName("Ｂｉｔｃｏｉｎ"), undefined, "full-width letters");
  assert.equal(cleanValidatorName("Silt-One"), "Silt-One");
});
