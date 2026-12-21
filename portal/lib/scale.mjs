// Minimal SCALE codec and storage-key helpers for the v2 reader. Only what the portal reads.
import {xxh64, twox128} from "../../chain/xxhash.mjs";
import {accountId, blake2b128, receivingAddress} from "../../vendor/address.mjs";

export const hex = bytes => "0x" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
export function unhex(h) {
  if (typeof h !== "string" || !/^0x([0-9a-f]{2})*$/i.test(h)) throw new Error("Invalid hex from node.");
  const out = new Uint8Array((h.length - 2) / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 + 2 * i, 4 + 2 * i), 16);
  return out;
}

// The largest a block can be (the runtime's max block length, 10 MiB). One value inside a block,
// such as a runtime upgrade's code (about 2.5 MB), can be nearly that big.
export const MAX_BLOCK_BYTES = 10 * 1024 * 1024;

export class Scale {
  constructor(input) { this.b = typeof input === "string" ? unhex(input) : input; this.i = 0; }
  take(n) {
    if (this.i + n > this.b.length) throw new Error("Truncated SCALE data.");
    const v = this.b.subarray(this.i, this.i + n); this.i += n; return v;
  }
  uint(n) { const b = this.take(n); let v = 0n; for (let k = n - 1; k >= 0; k--) v = (v << 8n) | BigInt(b[k]); return v; }
  u8() { return Number(this.uint(1)); }
  u16() { return Number(this.uint(2)); }
  u32() { return Number(this.uint(4)); }
  u64() { return this.uint(8); }
  u128() { return this.uint(16); }
  bool() { const v = this.u8(); if (v > 1) throw new Error("Invalid SCALE bool."); return v === 1; }
  compact() {
    const first = this.b[this.i], mode = first & 3;
    if (mode === 0) { this.i += 1; return BigInt(first >> 2); }
    if (mode === 1) return this.uint(2) >> 2n;
    if (mode === 2) return this.uint(4) >> 2n;
    this.i += 1;
    return this.uint((first >> 2) + 4);
  }
  len(limit = 1 << 20) { const n = Number(this.compact()); if (n > limit) throw new Error("SCALE length too large."); return n; }
  vec(read, limit) { const n = this.len(limit); const out = []; for (let k = 0; k < n; k++) out.push(read(this)); return out; }
  option(read) { return this.bool() ? read(this) : null; }
  bytes() { return this.take(this.len(MAX_BLOCK_BYTES)); }
  text() { return new TextDecoder().decode(this.bytes()); }
  account() { return receivingAddress(hex(this.take(32))); }
  done() { if (this.i !== this.b.length) throw new Error("Trailing SCALE data."); }
  get rest() { return this.b.length - this.i; }
}

const le = (v, n) => { let x = BigInt(v); const out = new Uint8Array(n); for (let k = 0; k < n; k++) { out[k] = Number(x & 255n); x >>= 8n; } return out; };
export const enc = {
  u16: v => le(v, 2), u32: v => le(v, 4), u64: v => le(v, 8),
  /** SCALE compact length (up to 2^30). */
  compact: n => n < 64 ? Uint8Array.of(n << 2) : n < 16384 ? le((n << 2) | 1, 2) : le((n << 2) | 2, 4),
  account: ss58 => unhex("0x" + accountId(ss58)),
  concat: (...parts) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; },
};

const xxBytes = v => le(v, 8);
export const twox64Concat = bytes => enc.concat(xxBytes(xxh64(bytes, 0n)), bytes);
export const blake2_128Concat = bytes => enc.concat(blake2b128(bytes), bytes);
export const identity = bytes => bytes;

/** Storage key: twox128(pallet) ++ twox128(item) ++ hashed keys. `keys` = [[hasher, bytes], …]. */
export function storageKey(pallet, item, ...keys) {
  return "0x" + twox128(pallet) + twox128(item) + keys.map(([h, b]) => hex(h(b)).slice(2)).join("");
}
/** The SCALE-encoded key bytes at the end of a full storage key (for Concat/Identity hashers). */
export function keyTail(fullKey, prefixHexLen) { return unhex("0x" + fullKey.slice(2 + prefixHexLen)); }
