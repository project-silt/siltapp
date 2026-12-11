// The shared silt_ vectors (silt-npos-addr sdk/bittensor-core tests/vectors/silt_addresses.json,
// commit cdfab2cd0 with the non-canonical base64url case, written by curve25519-dalek and checked by W7). Any mismatch is a finding.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {readAddress, decodeSilt, siltFromDescriptor, descriptorAccount, rejectsLegacyKeys, edwardsDecompresses, ristrettoDecompresses, fromHex, ss58} from "./address.mjs";

const SHA256 = "6b71cd04f8ed27711beaca8c857af29deb6e4ee3db8cd0529b4e767a53ed53ed";
const raw = readFileSync(new URL("./fixtures/silt_addresses.json", import.meta.url));
const V = JSON.parse(raw);
const refused = a => { try { decodeSilt(a); return false; } catch { return true; } };

test("fixture is the shared file", () => assert.equal(createHash("sha256").update(raw).digest("hex"), SHA256));
test("accounts: every post-quantum profile 4–9 round-trips", () => {
  for (const a of V.accounts) {
    const d = fromHex(a.descriptor), name = a.name + " " + a.seed.slice(0, 4);
    assert.equal(descriptorAccount(d), a.account, name);
    assert.equal(ss58(a.account), a.ss58, name);
    assert.equal(siltFromDescriptor(d), a.silt, name);
    assert.equal(a.silt.length, 104, name);
    assert.deepEqual(readAddress(a.silt), {ok: true, account: a.ss58, silt: a.silt}, name);
    assert.deepEqual(readAddress(a.ss58), {ok: true, account: a.ss58}, name);
  }
});
test("bad: every refusal refused, the accept accepted", () => {
  for (const b of V.bad) {
    if (b.expect === "accept") { assert.equal(refused(b.address), false, b.case); assert.equal(readAddress(b.address).ok, true, b.case); continue; }
    assert.equal(refused(b.address), true, b.case);
    // The send field trims pasted whitespace, as Silt Wallet's resolvePayee does; everything else is refused there too.
    if (!/leading space/.test(b.case)) assert.equal(readAddress(b.address).ok, false, b.case);
  }
});
test("curve_check: all 11 cases as curve25519-dalek decides them", () => {
  for (const c of V.curve_check) {
    const acc = fromHex(c.account);
    assert.equal(edwardsDecompresses(acc), c.edwards, c.case + " (Edwards)");
    assert.equal(ristrettoDecompresses(acc), c.ristretto, c.case + " (Ristretto)");
    assert.equal(rejectsLegacyKeys(acc), !c.classical_point, c.case);
  }
});
test("v1 accounts have no silt_ form, made or accepted", () => {
  for (const v of V.v1_accounts) {
    assert.equal(siltFromDescriptor(fromHex(v.descriptor)), null);
    assert.equal(refused(v.silt_that_must_be_refused), true);
    assert.equal(readAddress(v.silt_that_must_be_refused).ok, false);
  }
});

test("a zero commitment is refused for every profile, not only where the curve check catches it", () => {
  for (const algo of [4, 5, 6, 7, 8, 9]) {
    const d = new Uint8Array(66); d[0] = 2; d[1] = algo;
    assert.equal(siltFromDescriptor(d), null, "profile " + algo);
  }
});
