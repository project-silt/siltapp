import {test} from "node:test";
import assert from "node:assert/strict";
import {readAddress, decodeSilt, siltFromDescriptor, shortAddress, TEXT} from "./address.mjs";

// Vectors from silt-npos sdk/bittensor-core (receiving.rs, Dec 10) and Silt Wallet 4.1's address.test.ts;
// the accounts were checked against the wallet's own core (Keypair.fromHashedDescriptor).
const CLASSICAL = "silt_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB5Pe67H0woWt";
const MLDSA = "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M";
const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY";

test("silt_ addresses read to the same account as Silt Wallet", () => {
  assert.deepEqual(readAddress(MLDSA), {ok: true, account: "5CSfBmNByJVA3GVuH5CEGkba71yvYAUewfpJeNqbSTmTjX2q", silt: MLDSA});
  assert.equal(siltFromDescriptor(decodeSilt(MLDSA).descriptor), MLDSA);
});
test("the 61-character classical silt_ form is refused as another network's (W7 SA-H1)", () => {
  assert.equal(readAddress(CLASSICAL).message, TEXT.other);
  assert.equal(siltFromDescriptor(new Uint8Array([1, 1, ...Array(32).fill(7)])), null);
  // Any other length is a copying slip: the typo message, as in Silt Wallet (W7 SA-L1).
  for (const t of ["silt_abc", MLDSA + "A", MLDSA.slice(0, -1), CLASSICAL.slice(0, -1)]) assert.equal(readAddress(t).message, TEXT.typo, t);
});
test("a 5… address passes as it is", () => assert.deepEqual(readAddress(` ${ALICE} `), {ok: true, account: ALICE}));
test("typos, other networks and junk get the exact texts", () => {
  const typo = MLDSA.slice(0, -1) + "A";
  assert.equal(readAddress(typo).message, TEXT.typo);
  assert.equal(readAddress(MLDSA.slice(0, 40) + "B" + MLDSA.slice(41)).message, TEXT.typo);
  assert.equal(readAddress("SILT_" + MLDSA.slice(5)).message, TEXT.typo);
  assert.equal(readAddress(ALICE.slice(0, -1) + "Z").message, TEXT.typo);
  for (const t of ["tao_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB2_GKIFP7N0l", "bth2_x", "TAO_abc"]) assert.equal(readAddress(t).message, TEXT.bittensor);
  // Other formats are blocked, never converted: a Polkadot (prefix 0) address, raw hex, an EVM 0x address.
  for (const t of ["15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5", "d43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d",
    "0xd43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d", "0x52908400098527886E0F7030069857D2E4169EE7"])
    assert.equal(readAddress(t).code, "other", t);
  assert.equal(readAddress("").message, TEXT.empty);
  assert.equal(readAddress("hello").ok, false);
});
test("short forms", () => {
  assert.equal(shortAddress(MLDSA), "silt_AgQH…eF2M");
  assert.equal(shortAddress("5EPaWFdCGgWT3hmSVRZvguH5PtpwhhqvjrEFpxCnEs3kA3Yo"), "5EPaW…kA3Yo");
});

// Fixed ML-DSA and Falcon accounts have silt_ addresses too (Lee, Dec 11, option A), when their
// account ID can't be an Ed25519 or Ristretto key. The bittensor-core vectors are to follow.
import {descriptorAccount, rejectsLegacyKeys, fromHex} from "./address.mjs";
test("fixed-key descriptors: silt_ when the stateless check passes, refused when it doesn't", () => {
  let passed = 0, refused = 0;
  for (let i = 0; i < 64 && (!passed || !refused); i++) for (const algo of [5, 7, 9]) {
    const d = new Uint8Array(66); d[0] = 2; d[1] = algo; d.fill(i + 1, 2);
    const ok = rejectsLegacyKeys(fromHex(descriptorAccount(d)));
    const silt = siltFromDescriptor(d);
    if (ok) { passed++; assert.equal(silt.length, 104); const r = readAddress(silt); assert.equal(r.ok, true); assert.equal(r.silt, silt); }
    else { refused++; assert.equal(silt, null); }
  }
  assert.ok(passed && refused, "both outcomes seen");
});

// curve25519-dalek edge cases: a non-canonical y (y ≥ p) is reduced and still decompresses
// (ZIP-215), and so does x = 0 with the sign bit set; such accounts don't pass the stateless check.
test("dalek edge cases for the stateless check", () => {
  const le = n => Uint8Array.from({length: 32}, (_, i) => Number((n >> BigInt(8 * i)) & 255n));
  const p = 2n ** 255n - 19n;
  assert.equal(rejectsLegacyKeys(le(p + 1n)), false);          // y = p + 1 ≡ 1: the identity, non-canonical
  const signed = le(1n); signed[31] |= 0x80;
  assert.equal(rejectsLegacyKeys(signed), false);              // y = 1, x = 0, sign bit set
  assert.equal(rejectsLegacyKeys(le(0n)), false);              // zero: Ristretto identity
});

test("a pasted silt_ shows only what it became (ADDRESS-RULE-DEC17.md)", async () => {
  const {pastedAs, readAddress} = await import("./address.mjs");
  const {MOCK_MAIN, MOCK_MAIN_SILT} = await import("../data/mock-accounts.mjs");
  const r = readAddress(MOCK_MAIN_SILT);
  assert.ok(r.ok);
  assert.equal(r.account, MOCK_MAIN);
  assert.equal(pastedAs(r.account), "This is the Silt address " + MOCK_MAIN + ".");
  assert.equal(readAddress(" " + MOCK_MAIN_SILT + " ").account, MOCK_MAIN); // outer whitespace only
  for (const bad of [MOCK_MAIN_SILT.slice(0, -1), MOCK_MAIN_SILT.slice(0, 20) + " " + MOCK_MAIN_SILT.slice(20), "SILT_" + MOCK_MAIN_SILT.slice(5), ""]) assert.equal(readAddress(bad).ok, false, bad);
});

test("the shared address vectors (siltcli, wallet and siltapp give exactly these results)", async () => {
  const {readFileSync} = await import("node:fs");
  const {pastedAs} = await import("./address.mjs");
  const v = JSON.parse(readFileSync(new URL("./address-vectors.json", import.meta.url), "utf8"));
  assert.equal(pastedAs("{address}"), v.converted_message.replace("{address}", "{address}"));
  for (const c of v.silt_to_5) { const r = readAddress(c.input); assert.ok(r.ok, c.name); assert.equal(r.account, c.expected, c.name); assert.equal(pastedAs(r.account), v.converted_message.replace("{address}", c.expected), c.name); }
  for (const c of v.accept_5) { const r = readAddress(c.input); assert.ok(r.ok, c.name); assert.equal(r.account, c.expected, c.name); }
  // The outcome is the contract for every case (refused, never converted); the exact text is required for the check-digit typo and the other-network
  // and Bittensor refusals, not for empty, whitespace, inner-space, truncated or bad-checksum 5… input (W7, Dec 17).
  const outcomeOnly = /empty|whitespace|inner|truncat|5… with/i;
  for (const c of v.refuse) { const r = readAddress(c.input); assert.equal(r.ok, false, c.name); if (!outcomeOnly.test(c.name)) assert.equal(r.message, c.message, c.name); }
});
