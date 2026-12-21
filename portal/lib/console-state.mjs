// Silt Console, Chain state: from a pallet, a storage item and typed keys to the storage key, and from a
// storage key back to its decoded key parts. Hashers come from the metadata (0 Blake2_128, 1 Blake2_256,
// 2 Blake2_128Concat, 3 Twox128, 4 Twox256, 5 Twox64Concat, 6 Identity). Only the Concat hashers and
// Identity keep the key in the hash, so only those can be listed.
import {hex, unhex, enc, Scale} from "./scale.mjs";
import {xxh64, twox128} from "../../chain/xxhash.mjs";
import {blake2b128, blake2b256, accountId, receivingAddress} from "../../vendor/address.mjs";
import {decodeTree} from "./tree.mjs";

const SIZE = {u8: 1, u16: 2, u32: 4, u64: 8, u128: 16, u256: 32};
export const HASHER_NAMES = ["Blake2_128", "Blake2_256", "Blake2_128Concat", "Twox128", "Twox256", "Twox64Concat", "Identity"];
export const PAGE = 50;

const le8 = v => { const o = new Uint8Array(8); let x = BigInt(v); for (let k = 0; k < 8; k++) { o[k] = Number(x & 255n); x >>= 8n; } return o; };
export function hashWith(id, bytes) {
  switch (id) {
    case 0: return blake2b128(bytes);
    case 1: return blake2b256(bytes);
    case 2: return enc.concat(blake2b128(bytes), bytes);
    case 3: return unhex("0x" + twox128Bytes(bytes));
    case 4: return enc.concat(le8(xxh64(bytes, 0n)), le8(xxh64(bytes, 1n)), le8(xxh64(bytes, 2n)), le8(xxh64(bytes, 3n)));
    case 5: return enc.concat(le8(xxh64(bytes, 0n)), bytes);
    case 6: return bytes;
    default: throw new Error(`Unknown hasher ${id}.`);
  }
}
const twox128Bytes = bytes => hex(enc.concat(le8(xxh64(bytes, 0n)), le8(xxh64(bytes, 1n)))).slice(2);
export const listable = hashers => hashers.every(h => h === 2 || h === 5 || h === 6);

/** The type id of each key part of a storage entry ([] for a plain item). */
export function keyTypes(reg, entry) {
  if (!entry.hashers.length) return [];
  if (entry.hashers.length === 1) return [entry.key];
  const t = reg.types[entry.key];
  if (t?.def.kind !== "tuple" || t.def.types.length !== entry.hashers.length) throw new Error("This item's key type isn't a tuple the page can read.");
  return t.def.types;
}

const isAccountT = t => t.path.at(-1) === "AccountId32";
const resolve = (types, id) => { let t = types[id]; while (t?.def.kind === "composite" && t.def.fields.length === 1 && !isAccountT(t)) { id = t.def.fields[0].type; t = types[id]; } return {id, t}; };

/** What an input for this key type looks like: {kind: "account"|"uint"|"hex"|"text"|"bool", bits?, len?, label}. */
export function keyInputKind(types, typeId) {
  const {t} = resolve(types, typeId);
  if (!t) return {kind: "hex", label: "hex"};
  if (isAccountT(t)) return {kind: "account", label: "Silt address (5…)"};
  const d = t.def;
  if (d.kind === "primitive") {
    if (SIZE[d.prim]) return {kind: "uint", bits: SIZE[d.prim] * 8, label: d.prim};
    if (d.prim === "bool") return {kind: "bool", label: "bool"};
    if (d.prim === "str") return {kind: "text", label: "text"};
  }
  if (d.kind === "array" && types[d.type]?.def.kind === "primitive" && types[d.type].def.prim === "u8") return {kind: "hex", len: d.len, label: `${d.len} bytes (0x…)`};
  if (d.kind === "compact") return {kind: "uint", bits: 128, label: "number"};
  return {kind: "hex", label: "SCALE bytes (0x…)"};
}

/** One typed input (a string) to its SCALE bytes. Throws a plain-words error for a bad input. */
export function encodeKeyInput(types, typeId, text) {
  const k = keyInputKind(types, typeId), v = String(text ?? "").trim();
  if (!v) throw new Error("Fill in this key.");
  switch (k.kind) {
    case "account": { if (!/^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(v)) throw new Error("Enter a Silt address (it starts with 5)."); return unhex("0x" + accountId(v)); }
    case "uint": {
      if (!/^\d+$/.test(v)) throw new Error("Enter a whole number.");
      const n = BigInt(v); if (n >= 1n << BigInt(k.bits)) throw new Error(`Too large for ${k.label}.`);
      const out = new Uint8Array(k.bits / 8); let x = n; for (let i = 0; i < out.length; i++) { out[i] = Number(x & 255n); x >>= 8n; } return out;
    }
    case "bool": if (v !== "true" && v !== "false") throw new Error("Enter true or false."); return Uint8Array.of(v === "true" ? 1 : 0);
    case "text": { const b = new TextEncoder().encode(v); return enc.concat(compactBytes(b.length), b); }
    default: { const b = unhex(/^0x/i.test(v) ? v : "0x" + v); if (k.len && b.length !== k.len) throw new Error(`Expected ${k.len} bytes.`); return b; }
  }
}
const compactBytes = n => (n < 64 ? Uint8Array.of(n << 2) : n < 16384 ? Uint8Array.of(((n << 2) | 1) & 255, ((n << 2) | 1) >> 8) : enc.concat(Uint8Array.of(((n << 2) | 2) & 255, (n << 2 >> 8) & 255, (n << 2 >> 16) & 255, (n << 2 >> 24) & 255)));

export function itemPrefix(reg, pallet, item) {
  const p = reg.pallets.find(x => x.name === pallet); if (!p) throw new Error(`No pallet ${pallet}.`);
  if (!reg.storage[pallet]?.[item]) throw new Error(`No storage item ${pallet}.${item}.`);
  return "0x" + twox128(p.prefix) + twox128(item);
}
/** Full key from typed inputs for all keys, or a prefix (for listing) when only the leading ones are given. */
export function storageKeyFor(reg, pallet, item, inputs) {
  const entry = reg.storage[pallet][item], kt = keyTypes(reg, entry);
  if (inputs.length > kt.length) throw new Error("Too many keys.");
  const parts = inputs.map((t, i) => hashWith(entry.hashers[i], encodeKeyInput(reg.types, kt[i], t)));
  return {key: itemPrefix(reg, pallet, item) + parts.map(p => hex(p).slice(2)).join(""), complete: inputs.length === kt.length};
}

/** The key parts of a full storage key, decoded (only for listable hashers; others return null for that part). */
export function decodeKey(reg, pallet, item, fullKey) {
  const entry = reg.storage[pallet][item], kt = keyTypes(reg, entry), prefix = itemPrefix(reg, pallet, item);
  if (!fullKey.startsWith(prefix)) throw new Error("Key does not belong to this item.");
  let rest = unhex("0x" + fullKey.slice(prefix.length)), at = 0; const parts = [];
  for (let i = 0; i < kt.length; i++) {
    const h = entry.hashers[i], skip = h === 2 ? 16 : h === 5 ? 8 : 0;
    if (h !== 2 && h !== 5 && h !== 6) { parts.push(null); const size = h === 0 ? 16 : h === 1 ? 32 : h === 3 ? 16 : 32; at += size; continue; }
    const s = new Scale(rest.subarray(at + skip));
    const {node} = decodeTreeFrom(reg.types, kt[i], s);
    at += skip + s.i; parts.push(node);
  }
  return parts;
}
function decodeTreeFrom(types, id, s) { const r = decodeTree(types, id, s); return {node: r.node}; }
