// Encodes a wallet-API call ({pallet, method, args}) to the runtime's call bytes, only so the
// portal can ask the chain what it would cost (TransactionPaymentCallApi_query_call_info).
// siltapp never signs or submits these bytes; Silt Wallet builds its own transaction.
//
// Reads only the type registry of the chain's metadata (V14+): the RuntimeCall enum gives the
// pallet and call indices and every argument's type, so nothing here is hand-coded per call.
import {Scale, unhex} from "./scale.mjs";
import {accountId} from "../../vendor/address.mjs";

const PRIMS = ["bool", "char", "str", "u8", "u16", "u32", "u64", "u128", "u256", "i8", "i16", "i32", "i64", "i128", "i256"];
const SIZE = {u8: 1, u16: 2, u32: 4, u64: 8, u128: 16, u256: 32, i8: 1, i16: 2, i32: 4, i64: 8, i128: 16, i256: 32};

function field(s) {
  return {name: s.option(r => r.text()), type: Number(s.compact()), typeName: s.option(r => r.text()), docs: s.vec(r => r.text())};
}

function typeDef(s) {
  switch (s.u8()) {
    case 0: return {kind: "composite", fields: s.vec(field)};
    case 1: return {kind: "variant", variants: s.vec(r => ({name: r.text(), fields: r.vec(field), index: r.u8(), docs: r.vec(x => x.text())}))};
    case 2: return {kind: "sequence", type: Number(s.compact())};
    case 3: return {kind: "array", len: Number(s.uint(4)), type: Number(s.compact())};
    case 4: return {kind: "tuple", types: s.vec(r => Number(r.compact()))};
    case 5: return {kind: "primitive", prim: PRIMS[s.u8()]};
    case 6: return {kind: "compact", type: Number(s.compact())};
    case 7: return {kind: "bits", store: Number(s.compact()), order: Number(s.compact())};
    default: throw new Error("Unknown metadata type.");
  }
}

// Returns {types, call} where call is the RuntimeCall type id.
export function readRegistry(metadataHex) {
  const s = new Scale(metadataHex);
  if (s.uint(4) !== 0x6174656dn) throw new Error("Not runtime metadata.");
  const version = s.u8();
  if (version < 14) throw new Error("Metadata V14 or later is needed.");
  const types = [];
  for (const t of s.vec(r => ({id: Number(r.compact()), path: r.vec(x => x.text()), params: r.vec(x => ({name: x.text(), type: x.option(y => Number(y.compact()))})), def: typeDef(r), docs: r.vec(x => x.text())}), 1 << 16)) types[t.id] = t;
  const call = types.findIndex(t => t?.path.at(-1) === "RuntimeCall" && t.def.kind === "variant");
  if (call < 0) throw new Error("No RuntimeCall in metadata.");
  return {types, call};
}

const le = (v, n) => { let x = BigInt.asUintN(n * 8, BigInt(v)); const out = new Uint8Array(n); for (let k = 0; k < n; k++) { out[k] = Number(x & 0xffn); x >>= 8n; } return out; };
function compact(v) {
  v = BigInt(v);
  if (v < 0n) throw new Error("Negative compact.");
  if (v < 1n << 6n) return le(v << 2n, 1);
  if (v < 1n << 14n) return le((v << 2n) | 1n, 2);
  if (v < 1n << 30n) return le((v << 2n) | 2n, 4);
  let n = 0; for (let x = v; x > 0n; x >>= 8n) n++;
  return new Uint8Array([((n - 4) << 2) | 3, ...le(v, n)]);
}
const cat = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const isU8 = (types, id) => types[id].def.kind === "primitive" && types[id].def.prim === "u8";

// Byte strings: an SS58 address or 0x hex.
function bytesOf(v) {
  if (v instanceof Uint8Array) return v;
  if (typeof v === "string" && v.startsWith("0x")) return unhex(v);
  if (typeof v === "string") return unhex("0x" + accountId(v));
  throw new Error("Expected bytes.");
}

function encode(types, id, v) {
  const t = types[id], d = t.def;
  switch (d.kind) {
    case "primitive":
      if (d.prim === "bool") return new Uint8Array([v ? 1 : 0]);
      if (d.prim === "str") { const b = new TextEncoder().encode(String(v)); return cat([compact(b.length), b]); }
      if (d.prim === "char") throw new Error("char is not used in calls.");
      return le(v, SIZE[d.prim]);
    case "compact": return compact(typeof v === "object" && v !== null ? Object.values(v)[0] : v);
    case "array":
      if (isU8(types, d.type)) { const b = bytesOf(v); if (b.length !== d.len) throw new Error(`Expected ${d.len} bytes.`); return b; }
      return cat(Array.from({length: d.len}, (_, k) => encode(types, d.type, v[k])));
    case "sequence":
      if (isU8(types, d.type) && !Array.isArray(v)) { const b = typeof v === "string" && !v.startsWith("0x") ? new TextEncoder().encode(v) : bytesOf(v); return cat([compact(b.length), b]); }
      return cat([compact(v.length), ...v.map(x => encode(types, d.type, x))]);
    case "tuple": { const vals = Array.isArray(v) ? v : Object.values(v ?? {}); return cat(d.types.map((ty, k) => encode(types, ty, vals[k]))); }
    case "composite": {
      if (d.fields.length === 1 && (!d.fields[0].name || typeof v !== "object" || v === null || !(d.fields[0].name in v))) return encode(types, d.fields[0].type, v);
      if (d.fields.every(f => !f.name)) return cat(d.fields.map((f, k) => encode(types, f.type, v[k])));
      return cat(d.fields.map(f => { if (!(f.name in v)) throw new Error(`Missing ${f.name}.`); return encode(types, f.type, v[f.name]); }));
    }
    case "variant": {
      if (t.path.at(-1) === "Option" && t.path.length === 1) {
        if (v === null || v === undefined) return new Uint8Array([0]);
        return cat([new Uint8Array([1]), encode(types, d.variants.find(x => x.name === "Some").fields[0].type, v)]);
      }
      // A plain address where the runtime takes a MultiAddress means its Id form.
      if (t.path.at(-1) === "MultiAddress" && typeof v === "string") v = {Id: v};
      const [name, payload] = typeof v === "string" ? [v, undefined] : Object.entries(v)[0];
      const vr = d.variants.find(x => x.name === name);
      if (!vr) throw new Error(`Unknown option ${name}.`);
      if (!vr.fields.length) return new Uint8Array([vr.index]);
      if (vr.fields.length === 1 && !vr.fields[0].name) return cat([new Uint8Array([vr.index]), encode(types, vr.fields[0].type, payload)]);
      return cat([new Uint8Array([vr.index]), ...vr.fields.map((f, k) => encode(types, f.type, f.name ? payload[f.name] : payload[k]))]);
    }
    default: throw new Error(`Can't encode ${d.kind}.`);
  }
}

export function encodeCall({types, call}, {pallet, method, args = {}}) {
  const p = types[call].def.variants.find(x => x.name === pallet);
  if (!p) throw new Error(`No pallet ${pallet}.`);
  const callType = types[p.fields[0].type];
  const m = callType.def.variants.find(x => x.name === method);
  if (!m) throw new Error(`No call ${pallet}.${method}.`);
  return cat([new Uint8Array([p.index, m.index]), ...m.fields.map(f => {
    if (!(f.name in args)) throw new Error(`Missing ${f.name}.`);
    return encode(types, f.type, args[f.name]);
  })]);
}
