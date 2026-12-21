// Silt Console: any SCALE value from the chain's metadata as a tree of plain nodes, for display.
// The data is untrusted: every decode has a depth limit, a node budget, a time budget and an input
// size cap, and text from the chain stays text (nothing here builds markup).
// Node kinds: num, bool, text, account, bytes, struct, enum, list, tuple, unknown.
import {Scale, hex} from "./scale.mjs";
import {receivingAddress} from "../../vendor/address.mjs";

const SIZE = {u8: 1, u16: 2, u32: 4, u64: 8, u128: 16, u256: 32, i8: 1, i16: 2, i32: 4, i64: 8, i128: 16, i256: 32};
export const TREE_LIMITS = Object.freeze({maxDepth: 16, maxNodes: 20000, maxMs: 400, maxInputBytes: 256 * 1024, maxShownItems: 200, maxShownBytes: 4096});

export class TreeLimit extends Error {}

// Text from the chain can hold invisible or direction-changing characters (for example U+202E), which could make
// a name look like something else. They are shown as visible escapes: \u{202E}.
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/gu;
export const showText = text => String(text).replace(HIDDEN, c => `\\u{${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}}`);
const BALANCE_NAME = /balance|currency|amount|stake$/i;
const isU8 = (types, id) => types[id]?.def.kind === "primitive" && types[id].def.prim === "u8";
const isAccountType = t => t.path.at(-1) === "AccountId32";
const typeLabel = (types, id) => { const t = types[id]; return t?.path.length ? t.path.at(-1) : (t?.def.kind === "primitive" ? t.def.prim : t?.def.kind ?? "?"); };

/** The input as bytes, or a TreeLimit error if it is bigger than allowed. */
export function treeInput(input, limits = TREE_LIMITS) {
  const s = input instanceof Scale ? input : new Scale(input);
  if (s.b.length > limits.maxInputBytes) throw new TreeLimit(`This value is ${s.b.length.toLocaleString("en-US")} bytes, over the ${limits.maxInputBytes.toLocaleString("en-US")} the page shows by default.`);
  return s;
}

/** decodeTree(types, typeId, input) → {node, bytesUsed, bytesLeft}. Throws TreeLimit or a SCALE error. */
export function decodeTree(types, id, input, limits = TREE_LIMITS, now = () => performance.now()) {
  const s = treeInput(input, limits), start = now(); let nodes = 0;
  const tick = () => {
    if (++nodes > limits.maxNodes) throw new TreeLimit("This value has too many parts to show.");
    if ((nodes & 63) === 0 && now() - start > limits.maxMs) throw new TreeLimit("Decoding this value took too long.");
  };
  const walk = (tid, depth, hint) => {
    tick();
    if (depth > limits.maxDepth) throw new TreeLimit("This value is nested too deeply to show.");
    const t = types[tid];
    if (!t) return {k: "unknown", note: `Type ${tid} is not in the metadata.`};
    const d = t.def, label = typeLabel(types, tid);
    switch (d.kind) {
      case "primitive": {
        if (d.prim === "bool") return {k: "bool", v: s.bool(), type: "bool"};
        if (d.prim === "str") return {k: "text", v: showText(s.text()), type: "str"};
        if (d.prim === "char") return {k: "text", v: showText(String.fromCodePoint(Number(s.uint(4)))), type: "char"};
        const n = SIZE[d.prim], raw = s.uint(n), v = d.prim.startsWith("i") ? BigInt.asIntN(n * 8, raw) : raw;
        return numNode(v, d.prim, hint);
      }
      case "compact": { const v = s.compact(); return numNode(v, "compact", hint ?? typeLabel(types, d.type)); }
      case "array": {
        if (isU8(types, d.type)) { const b = s.take(d.len); return d.len === 32 && isAccountType(t) ? {k: "account", v: receivingAddress(hex(b)), type: label} : bytesNode(b, label, limits); }
        const items = []; for (let i = 0; i < d.len; i++) items.push(walk(d.type, depth + 1)); return listNode(items, label, limits);
      }
      case "sequence": {
        if (isU8(types, d.type)) return bytesNode(s.bytes(), label, limits);
        const n = s.len(1 << 16), items = []; for (let i = 0; i < n; i++) items.push(walk(d.type, depth + 1)); return listNode(items, label, limits);
      }
      case "tuple": return {k: "tuple", type: label, items: d.types.map(ty => walk(ty, depth + 1))};
      case "composite": {
        if (isAccountType(t)) return {k: "account", v: receivingAddress(hex(s.take(32))), type: label};
        if (!d.fields.length) return {k: "struct", type: label, fields: []};
        if (d.fields.length === 1 && !d.fields[0].name) return walk(d.fields[0].type, depth + 1, [hint, label, d.fields[0].typeName].filter(Boolean).join(" "));
        return {k: "struct", type: label, fields: d.fields.map((f, i) => ({name: showText(f.name ?? String(i)), node: walk(f.type, depth + 1, f.typeName)}))};
      }
      case "variant": {
        const i = s.u8(), vr = d.variants.find(x => x.index === i);
        if (!vr) throw new Error(`Unknown variant ${i} of ${label}.`);
        const isOption = t.path.length === 1 && t.path[0] === "Option";
        return {k: "enum", type: label, variant: showText(vr.name), option: isOption, docs: showText(vr.docs?.join(" ").trim() ?? "") || undefined,
          fields: vr.fields.map((f, j) => ({name: showText(f.name ?? String(j)), node: walk(f.type, depth + 1, f.typeName)}))};
      }
      default: return {k: "unknown", type: label, note: `Can't show type kind ${d.kind}.`};
    }
  };
  const node = walk(id, 0);
  return {node, bytesUsed: s.i, bytesLeft: s.b.length - s.i};
}

function numNode(v, prim, hint) {
  const node = {k: "num", v: v.toString(), type: prim};
  if (hint && BALANCE_NAME.test(hint) && (prim === "u64" || prim === "u128" || prim === "compact")) node.silt = grainsToSilt(v);
  return node;
}
const grainsToSilt = v => { const neg = v < 0n, a = neg ? -v : v, w = a / 1_000_000_000n, f = (a % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, ""); return (neg ? "-" : "") + w.toString().replace(/\B(?=(\d{3})+$)/g, ",") + (f ? "." + f : "") + " SILT"; };
function bytesNode(b, type, limits) { const shown = b.length > limits.maxShownBytes ? b.subarray(0, limits.maxShownBytes) : b; return {k: "bytes", v: hex(shown), len: b.length, truncated: shown.length < b.length, type}; }
function listNode(items, type, limits) { return {k: "list", type, len: items.length, items: items.slice(0, limits.maxShownItems), truncated: items.length > limits.maxShownItems}; }

/** A short plain reading of a node, for one-line display. */
export function nodeText(n) {
  switch (n.k) {
    case "num": return n.silt ? `${n.v} (${n.silt})` : n.v;
    case "bool": return String(n.v);
    case "text": return JSON.stringify(n.v);
    case "account": return n.v;
    case "bytes": return n.v + (n.truncated ? "…" : "") + (n.len > 32 ? ` (${n.len} bytes)` : "");
    case "enum": return n.variant;
    default: return "";
  }
}
