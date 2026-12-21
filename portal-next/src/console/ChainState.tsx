// Chain state: pick a pallet, a storage item and its keys; read-only, no wallet needed.
import { useMemo, useState } from "react"
import { decodeTree, TREE_LIMITS, TreeLimit, showText } from "@silt/lib/tree.mjs"
import { storageKeyFor, decodeKey, keyTypes, keyInputKind, listable, PAGE, HASHER_NAMES } from "@silt/lib/console-state.mjs"
import { nodeText } from "@silt/lib/tree.mjs"
import type { Chain, Registry } from "./chain"
import { Tree } from "./Tree"

type Query = { id: number; mode: "one" | "list"; pallet: string; item: string; keys: string[]; at: string; start: string | null }
type Row = { key: string; raw: string | null }
type Result = { reg: Registry; at: string; rows: Row[]; next: string | null; key?: string } | { error: string }

let nextId = 1
const palletsWithStorage = (reg: Registry) => reg.pallets.filter((p: any) => p.hasStorage && Object.keys(reg.storage[p.name] ?? {}).length).map((p: any) => p.name as string)
const firstLine = (docs?: string[]) => showText((docs ?? []).join(" ").replace(/\s+/g, " ").trim())

async function resolveAt(chain: Chain, at: string): Promise<string> {
	const v = at.trim()
	if (!v) return chain.head.hash
	if (/^\d+$/.test(v)) { const h = await chain.rpc("chain_getBlockHash", [Number(v)]); if (!h) throw new Error(`There is no block ${v} yet.`); return h }
	if (/^0x[0-9a-fA-F]{64}$/.test(v)) return v.toLowerCase()
	throw new Error("“At block” takes a block number or a block hash (0x…).")
}

async function run(chain: Chain, q: Query): Promise<Result> {
	try {
		const at = await resolveAt(chain, q.at)
		const reg = q.at.trim() ? await chain.registryAt(at) : chain.reg
		const entry = reg.storage[q.pallet]?.[q.item]
		if (!entry) throw new Error(`${q.pallet}.${q.item} does not exist in the runtime at that block.`)
		const typed = q.keys.filter((k) => k.trim() !== "")
		if (q.mode === "one") {
			const { key, complete } = storageKeyFor(reg, q.pallet, q.item, entry.hashers.length ? q.keys : [])
			if (!complete) throw new Error("Fill in every key to read one value, or use “List entries”.")
			const raw = await chain.rpc("state_getStorage", [key, at])
			return { reg, at, key, rows: [{ key, raw }], next: null }
		}
		if (!listable(entry.hashers)) throw new Error(`Entries can’t be listed for this item: its key is hashed with ${entry.hashers.map((h: number) => HASHER_NAMES[h]).join(", ")}, which hides the key. Enter the keys instead.`)
		const { key: prefix } = storageKeyFor(reg, q.pallet, q.item, typed)
		const keys: string[] = await chain.rpc("state_getKeysPaged", [prefix, PAGE, q.start, at])
		const got = keys.length ? await chain.rpc("state_queryStorageAt", [keys, at]) : []
		const map = new Map<string, string | null>((got[0]?.changes ?? []) as [string, string | null][])
		return { reg, at, rows: keys.map((k) => ({ key: k, raw: map.get(k) ?? null })), next: keys.length === PAGE ? keys[keys.length - 1]! : null }
	} catch (e: any) { return { error: e?.message ?? "The read failed." } }
}

export function ChainState({ chain }: { chain: Chain }) {
	const reg = chain.reg
	const pallets = useMemo(() => palletsWithStorage(reg), [reg])
	const [pallet, setPallet] = useState(pallets.includes("System") ? "System" : pallets[0]!)
	const items = useMemo(() => Object.keys(reg.storage[pallet] ?? {}), [reg, pallet])
	const [item, setItem] = useState(items.includes("Account") ? "Account" : items[0]!)
	const entry = reg.storage[pallet]?.[item]
	const kt: number[] = useMemo(() => { try { return entry ? keyTypes(reg, entry) : [] } catch { return [] } }, [reg, entry])
	const [keys, setKeys] = useState<string[]>([])
	const [at, setAt] = useState("")
	const [err, setErr] = useState("")
	const [queries, setQueries] = useState<{ q: Query; res: Result | null }[]>([])

	const pickPallet = (p: string) => { setPallet(p); const it = Object.keys(reg.storage[p] ?? {}); setItem(it[0]!); setKeys([]); setErr("") }
	const pickItem = (i: string) => { setItem(i); setKeys([]); setErr("") }
	const add = async (mode: "one" | "list") => {
		const q: Query = { id: nextId++, mode, pallet, item, keys: kt.map((_, i) => keys[i] ?? ""), at, start: null }
		if (mode === "one" && kt.length && q.keys.some((k) => !k.trim())) { setErr("Fill in every key, or use “List entries” to browse."); return }
		if (mode === "list" && kt.length === 0) { setErr("This item has no keys. Use “Read value”."); return }
		setErr("")
		setQueries((x) => [{ q, res: null }, ...x])
		const res = await run(chain, q)
		setQueries((x) => x.map((e) => (e.q.id === q.id ? { q, res } : e)))
	}
	const more = async (id: number) => {
		const cur = queries.find((e) => e.q.id === id); if (!cur || !cur.res || "error" in cur.res || !cur.res.next) return
		const q2 = { ...cur.q, start: cur.res.next }
		const res = await run(chain, q2)
		setQueries((x) => x.map((e) => (e.q.id === id ? { q: q2, res: "error" in res ? res : { ...res, rows: [...((cur.res as any).rows), ...res.rows] } } : e)))
	}

	return (
		<>
			<section className="c-card" data-chain-state-form>
				<h2>Chain state</h2>
				<p className="c-note">Read any storage item the runtime has. Reads need no wallet. Names are shown exactly as the chain spells them.</p>
				<div className="c-grid">
					<label>Pallet<select data-pallet value={pallet} onChange={(e) => pickPallet(e.target.value)}>{pallets.map((p: string) => <option key={p} value={p}>{showText(p)}</option>)}</select></label>
					<label>Storage item<select data-item value={item} onChange={(e) => pickItem(e.target.value)}>{items.map((i) => <option key={i} value={i}>{showText(i)}</option>)}</select></label>
				</div>
				{entry && <p className="c-docs" data-item-docs>{firstLine(entry.docs) || "No description."} <span className="c-dim">{kt.length ? `Keys: ${entry.hashers.map((h: number, i: number) => `${keyInputKind(reg.types, kt[i]!).label} (${HASHER_NAMES[h]})`).join(", ")}.` : "No keys."} Value: {reg.types[entry.value]?.path.at(-1) ?? reg.types[entry.value]?.def.kind}{entry.optional ? ", may be unset" : ""}.</span></p>}
				{kt.length > 0 && (
					<div className="c-grid">
						{kt.map((t, i) => {
							const k = keyInputKind(reg.types, t)
							return <label key={i}><span>Key {kt.length > 1 ? i + 1 : ""} <span className="c-dim">{k.label}</span></span><input data-key-input={i} value={keys[i] ?? ""} spellCheck={false} autoComplete="off" placeholder={k.kind === "account" ? "5…" : ""} onChange={(e) => setKeys((x) => { const y = [...x]; y[i] = e.target.value; return y })} /></label>
						})}
					</div>
				)}
				<div className="c-grid">
					<label><span>At block <span className="c-dim">optional, number or hash; default is the latest finalized block</span></span><input data-at value={at} spellCheck={false} autoComplete="off" onChange={(e) => setAt(e.target.value)} /></label>
				</div>
				{err && <p className="c-bad" role="alert" data-form-error>{err}</p>}
				<div className="c-actions">
					<button className="c-btn" data-read onClick={() => add("one")}>Read value</button>
					{kt.length > 0 && entry && listable(entry.hashers) && <button className="c-btn ghost" data-list onClick={() => add("list")}>List entries</button>}
				</div>
			</section>
			{queries.map(({ q, res }) => (
				<section className="c-card" key={q.id} data-state-query={q.id}>
					<div className="c-card-head">
						<h3>{showText(q.pallet)}.{showText(q.item)}{q.mode === "one" && q.keys.length ? `(${showText(q.keys.join(", "))})` : q.mode === "list" ? " entries" : ""}</h3>
						<button className="c-x" aria-label="Remove this query" onClick={() => setQueries((x) => x.filter((e) => e.q.id !== q.id))}>×</button>
					</div>
					{!res && <p className="c-note" role="status">Reading…</p>}
					{res && "error" in res && <p className="c-bad" role="alert" data-result-error>{res.error}</p>}
					{res && !("error" in res) && <Rows q={q} res={res} onMore={() => more(q.id)} />}
				</section>
			))}
		</>
	)
}

function Rows({ q, res, onMore }: { q: Query; res: Extract<Result, { reg: any }>; onMore: () => void }) {
	const entry = res.reg.storage[q.pallet][q.item]
	return (
		<div data-state-result>
			<p className="c-dim">At block {res.at.slice(0, 12)}…</p>
			{res.rows.length === 0 && <p className="c-note">No entries.</p>}
			{res.rows.map((r) => <ValueRow key={r.key} q={q} entry={entry} reg={res.reg} row={r} list={q.mode === "list"} />)}
			{res.next && <button className="c-btn ghost" data-more onClick={onMore}>Next {PAGE}</button>}
			{q.mode === "list" && !res.next && res.rows.length > 0 && <p className="c-dim">End of the list.</p>}
		</div>
	)
}

function ValueRow({ q, entry, reg, row, list }: { q: Query; entry: any; reg: Registry; row: Row; list: boolean }) {
	const [big, setBig] = useState(false)
	const [raw, setRaw] = useState(false)
	const parts = useMemo(() => { if (!list) return null; try { return decodeKey(reg, q.pallet, q.item, row.key) } catch { return null } }, [list, reg, q, row.key])
	const unset = row.raw === null
	const bytes = unset ? entry.def : row.raw
	const decoded = useMemo(() => {
		if (!bytes || bytes === "0x") return { empty: true } as any
		try { const limits = big ? { ...TREE_LIMITS, maxInputBytes: 10 * 1024 * 1024 } : TREE_LIMITS; return { node: decodeTree(reg.types, entry.value, bytes, limits).node } }
		catch (e: any) { return { error: e instanceof TreeLimit ? e.message : `This value could not be read: ${e?.message ?? "bad data"}`, tooBig: e instanceof TreeLimit && /bytes, over/.test(e.message) } }
	}, [reg, entry, bytes, big])
	const size = bytes ? (bytes.length - 2) / 2 : 0
	return (
		<div className="c-value" data-value-row>
			{parts && <div className="c-keyline">{parts.map((n: any, i: number) => <span key={i} className="t-val t-addr">{n ? nodeText(n) : "(hashed)"}</span>)}</div>}
			{unset && <p className="c-dim" data-unset>{entry.optional ? "Not set." : "Not set. The chain reads this as its default value:"}</p>}
			{decoded.node && !(unset && entry.optional) && <div className="c-tree" data-tree><Tree node={decoded.node} /></div>}
			{decoded.empty && !unset && <p className="c-dim">Empty value.</p>}
			{decoded.error && <p className="c-bad" role="alert" data-decode-error>{decoded.error} {decoded.tooBig && <button className="c-link" onClick={() => setBig(true)}>Show anyway</button>}</p>}
			<div className="c-actions small">
				<button className="c-link" onClick={() => setRaw((x) => !x)}>{raw ? "Hide" : "Show"} raw ({size.toLocaleString("en-US")} bytes)</button>
			</div>
			{raw && <pre className="c-raw" data-raw>{row.key}{"\n"}{row.raw ?? "(not set)"}</pre>}
		</div>
	)
}
