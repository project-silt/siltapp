// xxHash64 and Twox128 for Substrate storage keys. Shared by the explorer, the portal and the
// market indexer (no other imports, so the indexer image stays small).
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n,
  P4 = 9650029242287828579n, P5 = 2870177450012600261n, M = (1n << 64n) - 1n;
const rotl = (x, r) => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & M;
const round = (acc, input) => rotl((acc + input * P2) & M, 31) * P1 & M;
const merge = (acc, val) => ((acc ^ round(0n, val)) * P1 + P4) & M;
function le(bytes, i, n) { let v = 0n; for (let k = n - 1; k >= 0; k--) v = (v << 8n) | BigInt(bytes[i + k]); return v; }
export function xxh64(bytes, seed = 0n) {
  let i = 0, h;
  const len = bytes.length;
  if (len >= 32) {
    let v1 = (seed + P1 + P2) & M, v2 = (seed + P2) & M, v3 = seed, v4 = (seed - P1) & M;
    for (; i + 32 <= len; i += 32) {
      v1 = round(v1, le(bytes, i, 8)); v2 = round(v2, le(bytes, i + 8, 8));
      v3 = round(v3, le(bytes, i + 16, 8)); v4 = round(v4, le(bytes, i + 24, 8));
    }
    h = (rotl(v1, 1) + rotl(v2, 7) + rotl(v3, 12) + rotl(v4, 18)) & M;
    h = merge(merge(merge(merge(h, v1), v2), v3), v4);
  } else h = (seed + P5) & M;
  h = (h + BigInt(len)) & M;
  for (; i + 8 <= len; i += 8) h = (rotl(h ^ round(0n, le(bytes, i, 8)), 27) * P1 + P4) & M;
  if (i + 4 <= len) { h = (rotl(h ^ (le(bytes, i, 4) * P1 & M), 23) * P2 + P3) & M; i += 4; }
  for (; i < len; i++) h = rotl(h ^ (BigInt(bytes[i]) * P5 & M), 11) * P1 & M;
  h ^= h >> 33n; h = h * P2 & M; h ^= h >> 29n; h = h * P3 & M; h ^= h >> 32n;
  return h;
}
const hexLe = v => Array.from({length: 8}, (_, k) => Number((v >> BigInt(8 * k)) & 255n).toString(16).padStart(2, "0")).join("");
export function twox128(text) {
  const bytes = new TextEncoder().encode(text);
  return hexLe(xxh64(bytes, 0n)) + hexLe(xxh64(bytes, 1n));
}
