// Fail-closed check of Console's hide-list against the runtime metadata of both networks (saved copies; `--live` also reads the public nodes).
//   node scripts/console-hidelist.mjs            (build step: runs before every Console build)
import { readFileSync } from "node:fs"
import { readRegistry } from "../../portal/lib/meta.mjs"
import { listCalls } from "../../portal/lib/console-form.mjs"
import { classify } from "../../portal/lib/console-hide.mjs"
const here = (p) => new URL(p, import.meta.url)
const at = process.argv.indexOf("--file")
const file = JSON.parse(readFileSync(at > 0 ? process.argv[at + 1] : here("../src/console/hide-list.json"), "utf8"))
const sources = [["testnet spec 504 (saved)", readFileSync(here("../../portal/lib/fixtures/testnet-metadata-spec504.hex"), "utf8").trim()], ["mainnet spec 508 (saved)", readFileSync(here("../../portal/lib/fixtures/mainnet-metadata-spec508.hex"), "utf8").trim()]]
if (process.argv.includes("--live")) {
	for (const [name, url] of [["testnet", "https://testnet-rpc.siltnetwork.org/"], ["mainnet", "https://rpc.siltnetwork.org/"]]) {
		// A node that can't be read fails the check (exit 1): calls added by an upgrade must come to review, never pass unseen.
		try {
			const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "state_getMetadata", params: [] }), signal: AbortSignal.timeout(30000) })
			const hex = (await r.json()).result
			if (typeof hex !== "string" || !hex.startsWith("0x6d657461")) throw new Error("not metadata")
			sources.push([`${name} (live)`, hex])
		} catch (e) { console.log("FAIL", `${name} (live): the node could not be read (${e?.message ?? e}). The release stops here.`); process.exit(1) }
	}
}
let bad = 0
for (const [name, hex] of sources) {
	const r = classify(file, listCalls(readRegistry(hex)))
	console.log(r.ok ? "ok  " : "FAIL", `${name}: ${r.total} calls, ${r.shown} offered, ${r.total - r.shown} hidden`)
	for (const u of r.unclassified) console.log("     not classified:", u)
	for (const o of r.overlaps) console.log("     in both keep and hide:", o)
	for (const s of r.stale) console.log("     note (not in this runtime):", s)
	if (!r.ok) bad++
}
console.log(bad ? "FAILED: classify every pallet and call in src/console/hide-list.json, then have W7 review the change" : "all ok"); process.exit(bad ? 1 : 0)
