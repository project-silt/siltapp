// Three decoders on the same real extrinsics (W7: a disagreement fails the check):
//   the wallet's pinned Rust core (bittensor_core_wasm), the portal's decoder (portal/lib/meta.mjs), stock polkadot.js (saved results).
// Compares: signed or not, signer account, pallet.method, and every argument value (leaf by leaf).
//   SILT_WALLET_DIR=…/silt-wallet-443/apps/extension SILT_CHECK_DATA=…/silt-console-spike/data node scripts/console-core-check.mjs
import fs from "node:fs"
import { createHash } from "node:crypto"
import { readRegistry, decodeExtrinsic } from "../../portal/lib/meta.mjs"
import { receivingAddress } from "../../vendor/address.mjs"
const home = process.env.HOME
const W = (process.env.SILT_WALLET_DIR ?? `${home}/Documents/ChatGPT/silt-wallet-443/apps/extension`) + "/"
const D = (process.env.SILT_CHECK_DATA ?? `${home}/Documents/ChatGPT/silt-console-spike/data`) + "/"
const WASM = W + "public/bittensor_core_wasm_bg.wasm", PIN = "28827747577a35c77b9d5486ba7642276338fc00bdebc058a66409780b38b5c8"
const sha = createHash("sha256").update(fs.readFileSync(WASM)).digest("hex")
let bad = 0; const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
ok(sha === PIN, "the core wasm is the BUILD.md pin (" + sha.slice(0, 12) + "…)")
const core = await import(W + "src/vendor/bittensor-core/bittensor_core_wasm.js")
core.initSync({ module: fs.readFileSync(WASM) })
const metaHex = JSON.parse(fs.readFileSync(D + "meta.json")).result
const bytes = (h) => Uint8Array.from(Buffer.from(h.slice(2), "hex"))
const rv = fs.existsSync(D + "rv.json") ? JSON.parse(fs.readFileSync(D + "rv.json")) : { specVersion: 504, transactionVersion: 1 }
const rt = new core.Runtime(bytes(metaHex), rv.specVersion, rv.transactionVersion, 42), reg = readRegistry(metaHex)
console.log("runtime spec", rv.specVersion)
const blocks = JSON.parse(fs.readFileSync(D + "blocks.json")), stock = fs.existsSync(D + "stock-out.json") ? JSON.parse(fs.readFileSync(D + "stock-out.json")) : null
const SKIP = new Set(["call_index", "call_function", "call_module", "call_hash", "name", "type"])
const leaves = (v, out = []) => { // every scalar, depth first; keys, type names and call indexes are not compared
	if (v === null || v === undefined) return out
	if (Array.isArray(v)) { v.forEach((x) => leaves(x, out)); return out }
	if (typeof v === "object") { for (const [k, x] of Object.entries(v)) if (!SKIP.has(k)) leaves(x, out); return out }
	out.push(String(typeof v === "string" ? v.toLowerCase() : v)); return out
}
const norm = (s) => s.toLowerCase().replace(/_/g, "")
let n = 0, signed = 0, accSigner = 0, accCall = 0, accArgs = 0, accStock = 0, bump = {}
const diffs = []
for (const b of blocks) for (const [i, hex] of b.block.extrinsics.entries()) {
	const st = stock ? stock[n++] : (n++, null); const w = bytes(hex)
	const c = rt.decodeExtrinsic(w, false), p = decodeExtrinsic(reg, hex)
	const cs = !!c.address, ps = !!p.signed; if (cs !== ps) { diffs.push([b.number, i, "signed flag"]); continue }
	if (ps) signed++
	if (ps) { const coreSigner = receivingAddress("0x" + Buffer.from(bytes("0x" + c.address.Raw.slice(2).slice(0, 64))).toString("hex")); if (coreSigner === p.signer && (!st || p.signer === st.signer)) accSigner++; else diffs.push([b.number, i, `signer core ${coreSigner} portal ${p.signer} stock ${st?.signer}`]) } else accSigner++
	const cc = norm(`${c.call.call_module}.${c.call.call_function}`), pc = norm(`${p.call.pallet}.${p.call.method}`), sc = st ? norm(st.call) : cc
	if (cc === pc && pc === sc) accCall++; else diffs.push([b.number, i, `call core ${cc} portal ${pc} stock ${sc}`])
	const la = leaves(c.call.call_args), lb = leaves(p.call.args)
	// The core shows a byte string that is valid text as that text; the portal shows its hex. Same bytes.
	const same = la.length === lb.length && la.every((x, k) => x === lb[k] || (/^0x([0-9a-f]{2})*$/.test(lb[k]) && Buffer.from(lb[k].slice(2), "hex").toString("utf8").toLowerCase() === x))
	if (same) accArgs++; else { diffs.push([b.number, i, `args differ in ${cc}: core ${la.slice(0, 6).join(",")} … portal ${lb.slice(0, 6).join(",")}`]); bump[cc] = (bump[cc] ?? 0) + 1 }
	if (!st || (st.ok && st.size === w.length)) accStock++
}
console.log({ extrinsics: n, signed, signerAgree: accSigner, callAgree: accCall, argsAgree: accArgs, stockSizeMatch: accStock })
ok(accSigner === n, "signer account: core, portal and stock agree on every extrinsic")
ok(accCall === n, "pallet.method: all three agree on every extrinsic")
ok(accArgs === n, "argument values: core and portal agree leaf by leaf on every extrinsic")
for (const d of diffs.slice(0, 8)) console.log("  diff", d.join(" "))
const sigs = new Set(); for (const b of blocks.slice(0, 3)) for (const hex of b.block.extrinsics) { const c = rt.decodeExtrinsic(bytes(hex), false); if (c.signature) sigs.add(JSON.stringify(c.signature).slice(0, 30)) }
console.log("note: the core reports the 64-byte signature slot as a placeholder (" + [...sigs].join(" ") + "…); Console never shows it as a signature or as verified")
console.log(bad ? `${bad} FAILED` : "all ok"); process.exit(bad ? 1 : 0)
