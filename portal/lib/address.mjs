// Silt addresses (~/Documents/ChatGPT/ADDRESS-WORDING.md, Dec 11): one wording everywhere.
// An account has a `5…` form (SS58, prefix 42) and, if it is a v2 account the chain has a key
// record for, a `silt_…` form that carries its key descriptor. Both name the same account.
// Format (silt-npos sdk/bittensor-core keys/receiving.rs, Dec 10): "silt_" + base64url, no padding,
// of descriptor ‖ blake2-256(domain ‖ descriptor)[..8]. The account is
// blake2-256(account domain ‖ descriptor) (primitives/hashed lib.rs, mldsa.rs, falcon.rs).
import {accountId, blake2b256, receivingAddress} from "../../vendor/address.mjs";

const te = new TextEncoder();
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const toHex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
const fromHex = h => Uint8Array.from(h.replace(/^0x/, "").match(/../g) ?? [], p => parseInt(p, 16));

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function b64urlEncode(bytes) {
  let out = "", i = 0;
  for (; i + 2 < bytes.length; i += 3) { const n = bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2]; out += B64[n >> 18] + B64[n >> 12 & 63] + B64[n >> 6 & 63] + B64[n & 63]; }
  const rest = bytes.length - i;
  if (rest === 1) { const n = bytes[i] << 16; out += B64[n >> 18] + B64[n >> 12 & 63]; }
  if (rest === 2) { const n = bytes[i] << 16 | bytes[i + 1] << 8; out += B64[n >> 18] + B64[n >> 12 & 63] + B64[n >> 6 & 63]; }
  return out;
}
function b64urlDecode(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const out = []; let acc = 0, bits = 0;
  for (const ch of text) { acc = acc << 6 | B64.indexOf(ch); bits += 6; if (bits >= 8) { bits -= 8; out.push(acc >> bits & 255); } }
  const bytes = Uint8Array.from(out);
  return b64urlEncode(bytes) === text ? bytes : null; // canonical only
}

// Descriptor kinds. Classical (34 bytes): version 1, scheme 1 (sr25519) or 3 (ed25519), 32-byte commitment.
// Post-quantum (66 bytes): version 2, algorithm, 64-byte commitment. ML-DSA 4 (rotating) and 5 (fixed);
// Falcon profiles use their own account domain. 11 is a v1 account: it never has a silt_ form.
const MLDSA = {rotating: 4, fixed: 5, v1: 11};
const FALCON = {512: 6, fixed512: 7, 1024: 8, fixed1024: 9};
const FALCON_ACCOUNT = new Set(Object.values(FALCON)), FALCON_FIXED = new Set([FALCON.fixed512, FALCON.fixed1024]);

function domains(descriptor) {
  if (descriptor.length === 34 && descriptor[0] === 1 && (descriptor[1] === 1 || descriptor[1] === 3))
    return {check: "silt/hashed/v1/receiving", account: "silt/hashed/v1/account", fixed: false};
  if (descriptor.length === 66 && descriptor[0] === 2) {
    const a = descriptor[1];
    if (a === MLDSA.rotating || a === MLDSA.fixed) return {check: "silt/ms/v2/receiving", account: "silt/ms/v2/account", fixed: a === MLDSA.fixed};
    if (FALCON_ACCOUNT.has(a)) return {check: "silt/ms/v2/receiving", account: "silt/falcon/v1/account", fixed: FALCON_FIXED.has(a)};
  }
  return null;
}
const checksum = (domain, d) => blake2b256(cat(te.encode(domain), d)).subarray(0, 8);

/** The 5… form of a 32-byte account (hex or bytes). */
export const ss58 = account => receivingAddress("0x" + (typeof account === "string" ? account.replace(/^0x/, "") : toHex(account)));

/** The account (hex, no 0x) a key descriptor stands for. */
export function descriptorAccount(descriptor) {
  const d = domains(descriptor);
  if (!d) throw new Error("Unsupported key descriptor.");
  return toHex(blake2b256(cat(te.encode(d.account), descriptor)));
}

/** The silt_ form of a key descriptor, or null when it has none (v1 accounts, fixed keys). */
export function siltFromDescriptor(descriptor) {
  const d = domains(descriptor);
  if (!d || d.fixed) return null;
  return "silt_" + b64urlEncode(cat(descriptor, checksum(d.check, descriptor)));
}

/** Decode a silt_ address; throws Error with .code "typo" or "invalid". */
export function decodeSilt(text) {
  const fail = code => Object.assign(new Error(code), {code});
  if (!text.startsWith("silt_") || (text.length !== 61 && text.length !== 104)) throw fail("invalid");
  const body = b64urlDecode(text.slice(5));
  if (!body || (body.length !== 42 && body.length !== 74)) throw fail("invalid");
  const descriptor = body.subarray(0, body.length - 8), sum = body.subarray(body.length - 8);
  const d = domains(descriptor);
  // A changed character almost always breaks the descriptor's shape or the checksum: both are typos.
  if (!d || d.fixed || toHex(checksum(d.check, descriptor)) !== toHex(sum)) throw fail("typo");
  return {descriptor, account: descriptorAccount(descriptor)};
}

/** The exact texts (ADDRESS-WORDING.md "Sending"). */
export const TEXT = Object.freeze({
  known: "✓ Silt account",
  unknownTitle: "This address has never been used on Silt",
  unknownBody: "If it came from Bittensor, Polkadot or an exchange, SILT sent to it is lost for good and can't be recovered. Silt addresses from Silt Wallet 4 start with silt_.",
  unknownTick: "I've checked this address comes from a Silt wallet",
  bittensor: "That's a Bittensor address. Ask for their Silt address instead.",
  other: "That isn't a Silt address. Ask for their Silt address instead.",
  typo: "This address has a typo: its check digits don't match. Copy it again.",
  empty: "Enter a Silt address.",
  invalid: "That isn't a Silt address. Silt addresses start with silt_ or 5.",
});

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

/**
 * Read what someone typed or pasted into a send, payee or search field.
 * Returns {ok: true, account: "5…", silt?: "silt_…"} or {ok: false, code, message}.
 * Other networks' formats are refused, never converted to 5… (W7, Dec 11): Bittensor tao_/bth,
 * any SS58 prefix but 42, raw hex and 0x… EVM addresses.
 */
export function readAddress(input) {
  const text = String(input ?? "").trim();
  const no = code => ({ok: false, code, message: TEXT[code]});
  if (!text) return no("empty");
  if (/^(tao_|bth1_|bth2_)/i.test(text)) return no("bittensor");
  if (/^0x/i.test(text) || /^[0-9a-f]{40,}$/i.test(text)) return no("other");
  if (/^silt_/i.test(text)) {
    if (!text.startsWith("silt_")) return no("typo");
    try { const {account} = decodeSilt(text); return {ok: true, account: ss58(account), silt: text}; }
    catch (e) { return no(e.code === "typo" ? "typo" : "invalid"); }
  }
  if (/\s/.test(text)) return no("invalid");
  if (BASE58.test(text) && text.length >= 46 && text.length <= 50) {
    try { const hex = accountId(text); return {ok: true, account: ss58(hex)}; }
    catch (e) { return no(/prefix 42/.test(e.message) ? "other" : text.startsWith("5") ? "typo" : "invalid"); }
  }
  if (BASE58.test(text) && text.length > 40) return no("other"); // another network's SS58
  return no("invalid");
}

/** A shortened address for lists: silt_AgQH…7Q4q / 5EPaW…kA3Yo. */
export const shortAddress = a => !a ? "" : a.startsWith("silt_") ? a.slice(0, 9) + "…" + a.slice(-4) : a.length > 14 ? a.slice(0, 5) + "…" + a.slice(-5) : a;

export {fromHex, toHex};
