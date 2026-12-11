import {test} from "node:test";
import assert from "node:assert/strict";
import {readAddress, decodeSilt, siltFromDescriptor, shortAddress, TEXT} from "./address.mjs";

// Vectors from silt-npos sdk/bittensor-core (receiving.rs, Dec 10) and Silt Wallet 4.1's address.test.ts;
// the accounts were checked against the wallet's own core (Keypair.fromHashedDescriptor).
const CLASSICAL = "silt_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB5Pe67H0woWt";
const MLDSA = "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M";
const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY";

test("silt_ addresses read to the same account as Silt Wallet", () => {
  assert.deepEqual(readAddress(CLASSICAL), {ok: true, account: "5EsP7WBdbNc1DjdejDGRYgTtaRa7mhwrSptDYjB4sTtTX8c7", silt: CLASSICAL});
  assert.equal(readAddress(MLDSA).account, "5CSfBmNByJVA3GVuH5CEGkba71yvYAUewfpJeNqbSTmTjX2q");
  for (const a of [CLASSICAL, MLDSA]) assert.equal(siltFromDescriptor(decodeSilt(a).descriptor), a);
});
test("a 5… address passes as it is", () => assert.deepEqual(readAddress(` ${ALICE} `), {ok: true, account: ALICE}));
test("typos, other networks and junk get the exact texts", () => {
  const typo = CLASSICAL.slice(0, -1) + "A";
  assert.equal(readAddress(typo).message, TEXT.typo);
  assert.equal(readAddress(MLDSA.slice(0, 40) + "B" + MLDSA.slice(41)).message, TEXT.typo);
  assert.equal(readAddress("SILT_" + CLASSICAL.slice(5)).message, TEXT.typo);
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
