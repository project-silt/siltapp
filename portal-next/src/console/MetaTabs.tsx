// Constants, and Events and errors: browsable from the runtime's own metadata. Read-only, no wallet.
import { useMemo, useState } from "react"
import { decodeTree, showText } from "@silt/lib/tree.mjs"
import { decodeEvents } from "@silt/lib/meta.mjs"
import type { Chain, Registry } from "./chain"
import { Tree } from "./Tree"

const doc = (docs?: string[]) => showText((docs ?? []).join(" ").replace(/\s+/g, " ").trim())
const typeName = (reg: Registry, id: number) => { const t = reg.types[id]; return t ? (t.path.at(-1) ?? t.def.prim ?? t.def.kind) : "?" }

export function ConstantsTab({ chain }: { chain: Chain }) {
	const reg = chain.reg
	const pallets = useMemo(() => reg.pallets.filter((p: any) => Object.keys(reg.constantInfo[p.name] ?? {}).length).map((p: any) => p.name as string), [reg])
	const [pallet, setPallet] = useState(pallets.includes("Balances") ? "Balances" : pallets[0]!)
	const names = Object.keys(reg.constantInfo[pallet] ?? {})
	return (
		<>
			<section className="c-card">
				<h2>Constants</h2>
				<p className="c-note">Values the runtime fixes in its code, read from its metadata. Names are shown exactly as the chain spells them.</p>
				<label className="c-narrow"><span>Pallet</span><select data-pallet value={pallet} onChange={(e) => setPallet(e.target.value)}>{pallets.map((p: string) => <option key={p} value={p}>{showText(p)}</option>)}</select></label>
			</section>
			{names.map((n) => {
				const info = reg.constantInfo[pallet][n]
				let node: any = null, err = ""
				try { node = decodeTree(reg.types, info.type, reg.constants[pallet][n]).node } catch (e: any) { err = e?.message ?? "can't read this value" }
				return (
					<section className="c-card" key={n} data-constant={n}>
						<h3>{showText(n)} <span className="c-dim">{typeName(reg, info.type)}</span></h3>
						{doc(info.docs) && <p className="c-docs">{doc(info.docs)}</p>}
						{node && <div className="c-tree"><Tree node={node} /></div>}
						{err && <p className="c-bad">{err}</p>}
					</section>
				)
			})}
		</>
	)
}

const variantsOf = (reg: Registry, id: number | null) => (id === null ? [] : reg.types[id]?.def.variants ?? [])

export function EventsTab({ chain }: { chain: Chain }) {
	const reg = chain.reg
	const pallets = useMemo(() => reg.pallets.filter((p: any) => p.events !== null || p.errors !== null).map((p: any) => p), [reg])
	const [name, setName] = useState<string>(pallets.find((p: any) => p.name === "System")?.name ?? pallets[0].name)
	const pal = pallets.find((p: any) => p.name === name)!
	// A pallet's events are the variants of the type its metadata names; the pallet's Event enum itself holds the variants directly.
	const events = variantsOf(reg, pal.events), errors = variantsOf(reg, pal.errors)
	const [recent, setRecent] = useState<{ event: string; rows: any[] | null; msg?: string } | null>(null)
	const [pasted, setPasted] = useState("")
	const loadRecent = async (event: string) => {
		setRecent({ event, rows: null })
		try {
			const rows: any[] = []
			for (let n = chain.head.number; n > chain.head.number - 20 && n > 0; n--) {
				const hash = await chain.rpc("chain_getBlockHash", [n])
				const wire = await chain.rpc("state_getStorage", ["0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7", hash])
				for (const e of decodeEvents(reg, wire)) if (e.pallet === name && e.name === event) rows.push({ block: n, ...e })
			}
			setRecent({ event, rows })
		} catch (e: any) { setRecent({ event, rows: [], msg: e?.message ?? "The read failed." }) }
	}
	const found = useMemo(() => {
		const m = pasted.trim().match(/^(?:Module\s*\()?\s*(\d+)\s*,\s*(?:0x)?([0-9a-fA-F]+|\d+)\s*\)?$/)
		if (!m) return pasted.trim() ? "Enter it like Module(7, 3) or 7, 3 (pallet number, then error number)." : ""
		const p = reg.pallets.find((x: any) => x.index === Number(m[1])); if (!p) return `No pallet has the number ${m[1]}.`
		const code = /^\d+$/.test(m[2]!) ? Number(m[2]) : parseInt(m[2]!.slice(0, 2), 16)
		const v = variantsOf(reg, p.errors).find((x: any) => x.index === code)
		return v ? `${showText(p.name)}.${showText(v.name)}: ${doc(v.docs) || "no description"}` : `${showText(p.name)} has no error number ${code}.`
	}, [pasted, reg])
	return (
		<>
			<section className="c-card">
				<h2>Events and errors</h2>
				<p className="c-note">What each pallet can announce and the errors it can fail with, from the runtime’s metadata.</p>
				<label className="c-narrow"><span>Pallet</span><select data-pallet value={name} onChange={(e) => { setName(e.target.value); setRecent(null) }}>{pallets.map((p: any) => <option key={p.name} value={p.name}>{showText(p.name)}</option>)}</select></label>
			</section>
			<section className="c-card" data-events>
				<h3>Events ({events.length})</h3>
				{events.length === 0 && <p className="c-note">This pallet has no events.</p>}
				{events.map((v: any) => (
					<div className="c-value" key={v.name} data-event={v.name}>
						<div><strong>{showText(v.name)}</strong> <span className="c-dim">{v.fields.map((f: any) => `${showText(f.name ?? "")}${f.name ? ": " : ""}${typeName(reg, f.type)}`).join(", ")}</span></div>
						{doc(v.docs) && <p className="c-docs">{doc(v.docs)}</p>}
						<button className="c-link" data-recent onClick={() => loadRecent(v.name)}>Recent (last 20 blocks)</button>
						{recent && recent.event === v.name && (recent.rows === null ? <p className="c-note" role="status">Reading…</p> : recent.msg ? <p className="c-bad">{recent.msg}</p> : recent.rows.length === 0 ? <p className="c-dim" data-recent-empty>None in the last 20 blocks.</p> : <pre className="c-raw" data-recent-rows>{showText(recent.rows.map((r: any) => `#${r.block}  ${JSON.stringify(r.data)}`).join("\n"))}</pre>)}
					</div>
				))}
			</section>
			<section className="c-card" data-errors>
				<h3>Errors ({errors.length})</h3>
				{errors.length === 0 && <p className="c-note">This pallet has no errors.</p>}
				{errors.map((v: any) => <div className="c-value" key={v.name}><strong>{showText(v.name)}</strong> <span className="c-dim">#{v.index}</span>{doc(v.docs) && <p className="c-docs">{doc(v.docs)}</p>}</div>)}
			</section>
			<section className="c-card" data-error-lookup>
				<h3>Look up an error</h3>
				<p className="c-note">A failed call shows an error like Module(7, 3). Paste it to read it.</p>
				<label className="c-narrow"><span>Pallet number, error number</span><input data-error-input value={pasted} spellCheck={false} onChange={(e) => setPasted(e.target.value)} placeholder="Module(7, 3)" /></label>
				{found && <p data-error-found>{found}</p>}
			</section>
		</>
	)
}
