// The chain's type registry, from its metadata (V14+), and two uses of it:
// - encodeCall: a wallet-API call ({pallet, method, args}) to call bytes, only so the portal can
//   ask the chain what it would cost (TransactionPaymentCallApi_query_call_info). siltapp never
//   signs or submits these bytes; Silt Wallet builds its own transaction.
// - decodeEvents: a block's System.Events, for the indexer (trades, rewards, fees).
// Nothing is hand-coded per call or event: indices and field types come from the registry.
import {Scale, unhex, hex, MAX_BLOCK_BYTES} from "./scale.mjs";
import {accountId, receivingAddress} from "../../vendor/address.mjs";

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

// Returns {types, call, event, record}: the RuntimeCall, RuntimeEvent and EventRecord type ids.
export function readRegistry(metadataHex) {
  const s = new Scale(metadataHex);
  if (s.uint(4) !== 0x6174656dn) throw new Error("Not runtime metadata.");
  const version = s.u8();
  if (version < 14) throw new Error("Metadata V14 or later is needed.");
  const types = [];
  for (const t of s.vec(r => ({id: Number(r.compact()), path: r.vec(x => x.text()), params: r.vec(x => ({name: x.text(), type: x.option(y => Number(y.compact()))})), def: typeDef(r), docs: r.vec(x => x.text())}), 1 << 16)) types[t.id] = t;
  const call = types.findIndex(t => t?.path.at(-1) === "RuntimeCall" && t.def.kind === "variant");
  if (call < 0) throw new Error("No RuntimeCall in metadata.");
  const event = types.findIndex(t => t?.path.at(-1) === "RuntimeEvent" && t.def.kind === "variant");
  const record = types.findIndex(t => t?.path.join("::") === "frame_system::EventRecord");
  // Pallets (skipped, but needed to reach the extrinsic format that follows them).
  let extrinsic = null; const errors = {}, storage = {}, constants = {}, constantInfo = {}, pallets = [];
  if (version === 14) {
    s.vec(r => {
      const name = r.text();
      // Storage layout: per item its key hashers, key type and value type (hashers: 0 Blake2_128,
      // 1 Blake2_256, 2 Blake2_128Concat, 3 Twox128, 4 Twox256, 5 Twox64Concat, 6 Identity).
      let prefix = name;
      r.option(x => { prefix = x.text(); storage[name] = {}; x.vec(e => { const item = e.text(), optional = e.u8() === 0;
        let entry;
        if (e.u8() === 0) entry = {hashers: [], key: null, value: Number(e.compact())};
        else { const hashers = e.vec(y => y.u8()), key = Number(e.compact()); entry = {hashers, key, value: Number(e.compact())}; }
        // An unset item reads as its default (a "ValueQuery"), or as nothing (an "OptionQuery").
        const def = e.bytes(); storage[name][item] = {...entry, optional, def, docs: e.vec(y => y.text())}; }); });
      const calls = r.option(x => Number(x.compact())), events = r.option(x => Number(x.compact()));
      constants[name] = {}; constantInfo[name] = {}; r.vec(x => { const cn = x.text(), type = Number(x.compact()); constants[name][cn] = x.bytes(); constantInfo[name][cn] = {type, docs: x.vec(y => y.text())}; });
      const err = r.option(x => Number(x.compact())), index = r.u8();
      if (err !== null) errors[index] = {pallet: name, type: err};
      pallets.push({name, index, prefix, hasStorage: !!storage[name], calls, events, errors: err});
    }, 1 << 10);
    const ty = Number(s.compact()), xv = s.u8();
    const extensions = s.vec(r => ({identifier: r.text(), type: Number(r.compact()), additional: Number(r.compact())}));
    const param = name => types[ty].params.find(p => p.name === name)?.type ?? null;
    extrinsic = {version: xv, address: param("Address"), signature: param("Signature"), extra: param("Extra"), extensions};
  }
  return {types, call, event, record, extrinsic, errors, storage, constants, constantInfo, pallets};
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

// ---- Decoding ----------------------------------------------------------------------------------
// JSON-friendly values: integers up to u32 as numbers, wider ones as decimal strings; accounts as
// SS58 addresses; other byte strings as 0x hex; unit enum values as their name, others as
// {Name: value}; Option as null or the value; one-field wrappers (NetUid, balances) unwrapped.
const isAccount = t => t.path.at(-1) === "AccountId32";
export function decodeValue(types, id, s) {
  const t = types[id], d = t.def;
  switch (d.kind) {
    case "primitive": {
      if (d.prim === "bool") return s.bool();
      if (d.prim === "str") return s.text();
      if (d.prim === "char") return String.fromCodePoint(Number(s.uint(4)));
      const n = SIZE[d.prim], v = s.uint(n);
      const signed = d.prim.startsWith("i") ? BigInt.asIntN(n * 8, v) : v;
      return n <= 4 ? Number(signed) : signed.toString();
    }
    case "compact": {
      const v = s.compact(), inner = types[d.type];
      const small = inner.def.kind === "primitive" && SIZE[inner.def.prim] <= 4;
      return small ? Number(v) : v.toString();
    }
    case "array":
      if (isU8(types, d.type)) { const b = s.take(d.len); return d.len === 32 && isAccount(t) ? receivingAddress(hex(b)) : hex(b); }
      return Array.from({length: d.len}, () => decodeValue(types, d.type, s));
    case "sequence": {
      if (isU8(types, d.type)) return hex(s.bytes());
      const n = s.len(1 << 16); const out = [];
      for (let k = 0; k < n; k++) out.push(decodeValue(types, d.type, s));
      return out;
    }
    case "tuple": return d.types.map(ty => decodeValue(types, ty, s));
    case "composite": {
      if (isAccount(t)) return receivingAddress(hex(s.take(32)));
      if (d.fields.length === 1 && !d.fields[0].name) return decodeValue(types, d.fields[0].type, s);
      if (d.fields.every(f => !f.name)) return d.fields.map(f => decodeValue(types, f.type, s));
      const out = {};
      for (const f of d.fields) out[f.name] = decodeValue(types, f.type, s);
      return out;
    }
    case "variant": {
      const i = s.u8(), vr = d.variants.find(x => x.index === i);
      if (!vr) throw new Error(`Unknown variant ${i} of ${t.path.join("::")}.`);
      if (t.path.length === 1 && t.path[0] === "Option") return vr.name === "None" ? null : decodeValue(types, vr.fields[0].type, s);
      if (!vr.fields.length) return vr.name;
      if (vr.fields.length === 1 && !vr.fields[0].name) return {[vr.name]: decodeValue(types, vr.fields[0].type, s)};
      if (vr.fields.every(f => !f.name)) return {[vr.name]: vr.fields.map(f => decodeValue(types, f.type, s))};
      const o = {}; for (const f of vr.fields) o[f.name] = decodeValue(types, f.type, s);
      return {[vr.name]: o};
    }
    default: throw new Error(`Can't decode ${d.kind}.`);
  }
}

// System.Events storage value → [{phase, extrinsic (index or null), pallet, name, data}].
// data is an object of named fields (or an array for tuple-style events).
export function decodeEvents({types, event, record}, wire) {
  if (!wire) return [];
  const s = new Scale(wire), n = s.len(1 << 16), out = [];
  const runtimeEvent = types[event];
  const recordFields = types[record].def.fields;
  for (let k = 0; k < n; k++) {
    let phase = null, ev = null;
    for (const f of recordFields) {
      if (f.name === "event") {
        const pi = s.u8(), pv = runtimeEvent.def.variants.find(x => x.index === pi);
        if (!pv) throw new Error(`Unknown pallet event ${pi}.`);
        const et = types[pv.fields[0].type], ei = s.u8(), vr = et.def.variants.find(x => x.index === ei);
        if (!vr) throw new Error(`Unknown event ${pv.name}#${ei}.`);
        const named = vr.fields.every(x => x.name);
        const data = named ? {} : [];
        for (const [j, x] of vr.fields.entries()) { const v = decodeValue(types, x.type, s); if (named) data[x.name] = v; else data[j] = v; }
        ev = {pallet: pv.name, name: vr.name, data};
      } else if (f.name === "phase") phase = decodeValue(types, f.type, s);
      else decodeValue(types, f.type, s);
    }
    out.push({phase, extrinsic: phase && typeof phase === "object" && "ApplyExtrinsic" in phase ? phase.ApplyExtrinsic : null, ...ev});
  }
  s.done();
  return out;
}

// A block's extrinsic (hex) → {signed, signer, call: {pallet, method, args}}. The signer is an
// SS58 address; extensions are decoded and dropped.
export function decodeExtrinsic({types, call, extrinsic}, wire) {
  const s = new Scale(wire);
  s.len(MAX_BLOCK_BYTES);
  const v = s.u8(), signed = (v & 0x80) !== 0;
  // Only the formats seen on the chains are read: bare v4 (0x04), bare v5 (0x05) and signed v4 (0x84). Anything else, such as a
  // general v5 extrinsic (0x45), is refused whole: no partial signer, call or arguments.
  if (v !== 0x04 && v !== 0x05 && v !== 0x84) throw new Error(`Can’t read this transaction: its format (0x${v.toString(16).padStart(2, "0")}) isn’t one Silt tools read.`);
  let signer = null;
  if (signed) {
    if (!extrinsic?.address) throw new Error("Unknown extrinsic format.");
    // Id: an account. Raw: Silt's ML-DSA signer address, which starts with the 32-byte account
    // (account ‖ version ‖ algorithm ‖ generation ‖ key ‖ commitment ‖ signature; V2-MIGRATION.md §6).
    const a = decodeValue(types, extrinsic.address, s);
    if (typeof a === "string") signer = a;
    else if (a?.Id) signer = a.Id;
    else if (a?.Raw && a.Raw.length >= 66) signer = receivingAddress(a.Raw.slice(0, 66));
    else if (a?.Address32) signer = receivingAddress(a.Address32);
    decodeValue(types, extrinsic.signature, s);
    decodeValue(types, extrinsic.extra, s);
  }
  const pi = s.u8(), pv = types[call].def.variants.find(x => x.index === pi);
  if (!pv) throw new Error(`Unknown pallet ${pi}.`);
  const ct = types[pv.fields[0].type], mi = s.u8(), m = ct.def.variants.find(x => x.index === mi);
  if (!m) throw new Error(`Unknown call ${pv.name}#${mi}.`);
  const args = {};
  for (const f of m.fields) args[f.name] = decodeValue(types, f.type, s);
  s.done();
  return {signed, signer, call: {pallet: pv.name, method: m.name, args}};
}

// A decoded DispatchError → "Pallet.ErrorName" (or its variant name, e.g. "BadOrigin").
export function describeError({types, errors}, e) {
  if (!e) return null;
  if (typeof e === "string") return e;
  if (e.Module) {
    const {index, error} = e.Module, p = errors?.[index];
    const code = typeof error === "string" ? parseInt(error.slice(2, 4), 16) : Array.isArray(error) ? error[0] : error;
    const name = p ? types[p.type].def.variants?.find(v => v.index === code)?.name : null;
    return p ? `${p.pallet}.${name ?? "Error" + code}` : `Module ${index}`;
  }
  const [k, v] = Object.entries(e)[0];
  return typeof v === "string" ? `${k}.${v}` : k;
}

/** A pallet constant that is a plain unsigned integer (up to 64 bits), by exact pallet and name; null if the runtime has no such constant. */
export function intConstant(registry, pallet, name) {
  const b = registry.constants?.[pallet]?.[name];
  if (!b || b.length > 8) return null;
  let v = 0n; for (let k = b.length - 1; k >= 0; k--) v = (v << 8n) | BigInt(b[k]); return Number(v);
}
