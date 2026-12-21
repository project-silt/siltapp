// Silt Console, Extrinsics: build a form from the runtime metadata and turn what the user typed into the call's arguments in
// the wallet's JSON shape (integers up to u32 as numbers, wider as decimal strings, accounts as 5… addresses, unit enum values
// as their name, others as {Name: value}, Option as null or the value). Nothing here sends anything.
// A "draft" is what the form holds; finish() turns it into arguments or throws an Error whose text names the field.
import {encodeCall} from "./meta.mjs";

export const MAX_DEPTH = 8;
const BITS = {u8: 8, u16: 16, u32: 32, u64: 64, u128: 128, u256: 256, i8: 8, i16: 16, i32: 32, i64: 64, i128: 128, i256: 256};
const isU8 = (types, id) => types[id]?.def.kind === "primitive" && types[id].def.prim === "u8";
const last = t => t.path.at(-1);
const UNITS = {TaoBalance: "silt", AlphaBalance: "alpha"};
/** Walk through compacts and one-field wrappers: the innermost primitive and the unit named on the way (from the type, never from a field name). */
function innerInt(types, id) {
  let unit, t = types[id];
  for (let n = 0; n < 6 && t; n++) {
    unit = UNITS[last(t)] ?? unit;
    if (t.def.kind === "compact") t = types[t.def.type];
    else if (t.def.kind === "composite" && t.def.fields.length === 1) t = types[t.def.fields[0].type];
    else break;
  }
  return t?.def.kind === "primitive" && BITS[t.def.prim] ? {prim: t.def.prim, unit} : null;
}

/** What kind of input a type needs. */
export function shape(types, id, rootCall) {
  const t = types[id]; if (!t) return {k: "unsupported", why: `Type ${id} is not in the metadata.`};
  if (id === rootCall) return {k: "unsupported", why: "A call inside a call isn’t offered yet."};
  const d = t.def;
  switch (d.kind) {
    case "primitive":
      if (d.prim === "bool") return {k: "bool"};
      if (d.prim === "str") return {k: "text"};
      if (d.prim === "char") return {k: "unsupported", why: "Not used in calls."};
      return {k: "int", prim: d.prim, bits: BITS[d.prim]};
    case "compact": { const i = innerInt(types, id); return i && i.prim.startsWith("u") ? {k: "int", prim: "compact", bits: BITS[i.prim], unit: i.unit} : {k: "unsupported", why: "Unusual number type."}; }
    case "array": return isU8(types, d.type) ? (d.len === 32 && last(t) === "AccountId32" ? {k: "account"} : {k: "bytes", len: d.len}) : {k: "list", item: d.type, len: d.len};
    case "sequence": return isU8(types, d.type) ? {k: "bytes"} : {k: "list", item: d.type};
    case "tuple": return {k: "tuple", items: d.types};
    case "composite":
      if (last(t) === "AccountId32") return {k: "account"};
      if (d.fields.length === 1 && !d.fields[0].name) return {k: "wrap", inner: d.fields[0].type, unit: innerInt(types, id)?.unit};
      return {k: "struct", fields: d.fields.map((f, i) => ({name: f.name ?? String(i), type: f.type, typeName: f.typeName, docs: f.docs}))};
    case "variant": {
      if (t.path.length === 1 && t.path[0] === "Option") return {k: "option", inner: d.variants.find(v => v.name === "Some").fields[0].type};
      if (last(t) === "MultiAddress") return {k: "account"};
      return {k: "enum", variants: d.variants.map(v => ({name: v.name, index: v.index, docs: v.docs, fields: v.fields.map((f, i) => ({name: f.name ?? String(i), type: f.type, typeName: f.typeName}))}))};
    }
    default: return {k: "unsupported", why: `Can’t offer a ${d.kind} here.`};
  }
}

/** A starting draft for a type. */
export function blank(types, id, rootCall, depth = 0) {
  const s = shape(types, id, rootCall);
  if (depth > MAX_DEPTH) return {unsupported: "Nested too deeply."};
  switch (s.k) {
    case "bool": return false;
    case "text": case "int": case "account": return "";
    case "bytes": return {mode: "hex", text: ""};
    case "wrap": return blank(types, s.inner, rootCall, depth + 1);
    case "struct": return s.fields.map(f => blank(types, f.type, rootCall, depth + 1));
    case "tuple": return s.items.map(ty => blank(types, ty, rootCall, depth + 1));
    case "list": return s.len ? Array.from({length: s.len}, () => blank(types, s.item, rootCall, depth + 1)) : [];
    case "option": return {on: false, v: null};
    case "enum": return {variant: 0, fields: s.variants[0].fields.map(f => blank(types, f.type, rootCall, depth + 1))};
    default: return {unsupported: s.why};
  }
}
/** The draft for another enum variant, or for an option switched on. */
export const blankVariant = (types, id, rootCall, variant, depth = 0) => ({variant, fields: shape(types, id, rootCall).variants[variant].fields.map(f => blank(types, f.type, rootCall, depth + 1))});

const hexOf = text => "0x" + [...new TextEncoder().encode(text)].map(b => b.toString(16).padStart(2, "0")).join("");

/** Turn a draft into the wallet-shaped value, or throw an Error naming the field. */
export function finish(types, id, draft, rootCall, path = "value", depth = 0) {
  const s = shape(types, id, rootCall), at = m => new Error(`${path}: ${m}`);
  if (depth > MAX_DEPTH) throw at("nested too deeply");
  switch (s.k) {
    case "unsupported": throw at(s.why);
    case "bool": return draft === true;
    case "text": return String(draft);
    case "int": {
      const text = String(draft).trim(); if (text === "") throw at("enter a number");
      const signed = s.prim.startsWith("i"), bits = s.bits;
      if (!(signed ? /^-?\d+$/.test(text) : /^\d+$/.test(text))) throw at("enter a whole number" + (signed ? "" : " (no sign, no decimals)"));
      const v = BigInt(text), lo = signed ? -(1n << BigInt(bits - 1)) : 0n, hi = signed ? (1n << BigInt(bits - 1)) - 1n : (1n << BigInt(bits)) - 1n;
      if (v < lo || v > hi) throw at(`must be between ${lo} and ${hi}`);
      return s.prim === "compact" || bits > 32 ? v.toString() : Number(v);
    }
    case "account": { const t = String(draft).trim(); if (!t) throw at("enter a Silt address"); return t; }
    case "bytes": {
      const raw = draft?.mode === "text" ? hexOf(draft.text ?? "") : String(draft?.text ?? "").trim();
      if (!/^0x([0-9a-fA-F]{2})*$/.test(raw)) throw at("enter hex starting with 0x (pairs of digits)");
      if (s.len !== undefined && raw.length !== 2 + s.len * 2) throw at(`needs exactly ${s.len} bytes`);
      return raw.toLowerCase();
    }
    case "wrap": return finish(types, s.inner, draft, rootCall, path, depth + 1);
    case "struct": return Object.fromEntries(s.fields.map((f, i) => [f.name, finish(types, f.type, draft[i], rootCall, `${path}.${f.name}`, depth + 1)]));
    case "tuple": return s.items.map((ty, i) => finish(types, ty, draft[i], rootCall, `${path}[${i}]`, depth + 1));
    case "list": return draft.map((x, i) => finish(types, s.item, x, rootCall, `${path}[${i}]`, depth + 1));
    case "option": return draft.on ? finish(types, s.inner, draft.v, rootCall, path, depth + 1) : null;
    case "enum": {
      const v = s.variants[draft.variant]; if (!v) throw at("choose an option");
      if (!v.fields.length) return v.name;
      const vals = v.fields.map((f, i) => finish(types, f.type, draft.fields[i], rootCall, `${path}.${v.name}${v.fields[i].name !== String(i) ? "." + v.fields[i].name : ""}`, depth + 1));
      if (v.fields.length === 1 && v.fields[0].name === "0") return {[v.name]: vals[0]};
      return {[v.name]: v.fields.every(f => f.name === String(f.name) && /^\d+$/.test(f.name)) ? vals : Object.fromEntries(v.fields.map((f, i) => [f.name, vals[i]]))};
    }
  }
}

/** The calls the runtime has: [{pallet, method, docs, fields}] in runtime order. */
export function listCalls(reg) {
  const out = [];
  for (const p of reg.types[reg.call].def.variants) {
    const ct = reg.types[p.fields[0].type];
    for (const m of ct.def.variants) out.push({pallet: p.name, method: m.name, docs: (m.docs ?? []).join(" ").trim(), fields: m.fields.map(f => ({name: f.name, type: f.type, typeName: f.typeName, docs: (f.docs ?? []).join(" ").trim()}))});
  }
  return out;
}
/** Build every argument of a call from its drafts, then check the runtime can encode them. Returns {args, bytes}. */
export function buildCall(reg, call, drafts) {
  const args = {};
  for (const [i, f] of call.fields.entries()) args[f.name] = finish(reg.types, f.type, drafts[i], reg.call, f.name);
  const bytes = encodeCall(reg, {pallet: call.pallet, method: call.method, args});
  return {args, bytes};
}
export const blankCall = (reg, call) => call.fields.map(f => blank(reg.types, f.type, reg.call));
