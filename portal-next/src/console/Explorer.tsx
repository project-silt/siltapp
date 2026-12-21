// Explorer: the latest blocks, and one block with its extrinsics (signer, call, result) and events. Read-only.
import { useCallback, useEffect, useRef, useState } from "react"
import { readBlock, explainBlock } from "@silt/lib/block.mjs"
import { describeError } from "@silt/lib/meta.mjs"
import { showText } from "@silt/lib/tree.mjs"
import type { Chain } from "./chain"

const LIST = 15
const when = (ms: number) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "long" }) : "unknown time")
const short = (h: string, n = 10) => (h.length > 2 * n + 2 ? `${h.slice(0, n + 2)}…${h.slice(-6)}` : h)
const args = (a: unknown) => showText(JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 1) ?? "")

const route = () => { const m = location.hash.match(/^#\/explorer\/block\/(.+)$/); return m ? decodeURIComponent(m[1]!) : null }

export function Explorer({ chain }: { chain: Chain }) {
	const [block, setBlock] = useState<string | null>(route)
	useEffect(() => { const f = () => setBlock(route()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f) }, [])
	return block ? <BlockPage chain={chain} id={block} /> : <Latest chain={chain} />
}

const readOne = (chain: Chain, id: number | string) => {
	const rpc = (m: string, p?: any[]) => chain.rpc(m, p)
	return readBlock(rpc, id, (at: string) => chain.registryAt(at))
}

function Latest({ chain }: { chain: Chain }) {
	const [rows, setRows] = useState<any[]>([])
	const [best, setBest] = useState(chain.head.number)
	const [find, setFind] = useState("")
	const [msg, setMsg] = useState("")
	const cache = useRef(new Map<number, any>())
	useEffect(() => {
		let dead = false
		const tick = async () => { try { const h = await chain.rpc("chain_getHeader"); if (!dead) setBest(parseInt(h.number, 16)) } catch { /* keep the last */ } }
		tick(); const t = setInterval(tick, 6000)
		return () => { dead = true; clearInterval(t) }
	}, [chain])
	useEffect(() => {
		let dead = false
		;(async () => {
			for (let n = best; n > best - LIST && n > 0; n--) {
				if (cache.current.has(n)) continue
				try { const b = explainBlock(await readOne(chain, n), (e: any) => describeError(chain.reg, e)); cache.current.set(n, b); if (!dead) setRows((r) => r.concat([]).filter(Boolean)); } catch { cache.current.set(n, null) }
				if (dead) return
			}
		})()
		return () => { dead = true }
	}, [chain, best])
	useEffect(() => { setRows(Array.from({ length: LIST }, (_, i) => cache.current.get(best - i)).filter(Boolean)) })
	const go = () => {
		const v = find.trim()
		if (/^\d+$/.test(v) || /^0x[0-9a-fA-F]{64}$/.test(v)) { location.hash = `#/explorer/block/${v}`; return }
		setMsg("Enter a block number or a block hash (0x…).")
	}
	return (
		<>
			<section className="c-card">
				<h2>Explorer</h2>
				<div className="c-grid"><label className="c-narrow"><span>Find a block</span><input data-find value={find} placeholder="Block number or hash" spellCheck={false} onChange={(e) => { setFind(e.target.value); setMsg("") }} onKeyDown={(e) => e.key === "Enter" && go()} /></label></div>
				<div className="c-actions"><button className="c-btn ghost" data-go onClick={go}>Go</button></div>
				{msg && <p className="c-bad" role="alert">{msg}</p>}
			</section>
			<section className="c-card" data-latest>
				<h3>Latest blocks</h3>
				{rows.length === 0 && <p className="c-note" role="status">Reading blocks…</p>}
				<div className="c-table-wrap"><table className="c-table"><thead><tr><th>Block</th><th>Time</th><th>Extrinsics</th><th>Events</th><th>Hash</th></tr></thead><tbody>
					{rows.map((b) => <tr key={b.height} data-block-row={b.height}><td><a href={`#/explorer/block/${b.height}`}>{b.height.toLocaleString("en-US")}</a></td><td>{when(b.time)}</td><td>{b.extrinsics.length}</td><td>{b.events.length}</td><td className="t-val">{short(b.hash)}</td></tr>)}
				</tbody></table></div>
			</section>
		</>
	)
}

function BlockPage({ chain, id }: { chain: Chain; id: string }) {
	const [b, setB] = useState<any>(null)
	const [err, setErr] = useState("")
	const load = useCallback(async () => {
		setB(null); setErr("")
		try { setB(explainBlock(await readOne(chain, /^\d+$/.test(id) ? Number(id) : id), (e: any) => describeError(chain.reg, e))) }
		catch (e: any) { setErr(e?.message ?? "The block could not be read.") }
	}, [chain, id])
	useEffect(() => { load() }, [load])
	return (
		<>
			<section className="c-card"><a href="#/explorer">← Latest blocks</a></section>
			{err && <section className="c-card"><p className="c-bad" role="alert" data-block-error>{err}</p></section>}
			{!b && !err && <section className="c-card"><p className="c-note" role="status">Reading the block…</p></section>}
			{b && (
				<>
					<section className="c-card" data-block>
						<h2>Block {b.height.toLocaleString("en-US")}</h2>
						<dl className="c-dl">
							<dt>Time</dt><dd>{when(b.time)}</dd>
							<dt>Hash</dt><dd className="t-val">{b.hash}</dd>
							<dt>Parent</dt><dd className="t-val"><a href={`#/explorer/block/${b.parentHash}`}>{b.parentHash}</a></dd>
							<dt>Extrinsics</dt><dd>{b.extrinsics.length} ({b.signed} signed)</dd>
						</dl>
						<div className="c-actions">{b.height > 0 && <a className="c-btn ghost" href={`#/explorer/block/${b.height - 1}`}>Previous</a>}<a className="c-btn ghost" href={`#/explorer/block/${b.height + 1}`}>Next</a></div>
					</section>
					<section className="c-card" data-extrinsics>
						<h3>Extrinsics</h3>
						{b.extrinsics.map((x: any) => (
							<details className="c-value" key={x.idx} data-extrinsic={x.idx}>
								<summary><strong>{x.pallet ? `${showText(x.pallet)}.${showText(x.method)}` : "unreadable"}</strong> {x.pallet && <span className={x.ok ? "c-dim" : "c-bad"}>{x.ok ? "success" : `failed: ${showText(x.error ?? "")}`}</span>}</summary>
								{!x.pallet ? <dl className="c-dl" data-unreadable>
									<dt>Problem</dt><dd className="c-bad">Console can’t read this transaction. It shows no signer, call or arguments for it.</dd>
									<dt>Hash</dt><dd className="t-val">{x.hash}</dd>
									<dt>Length</dt><dd>{x.length === null ? "unknown" : `${Number(x.length).toLocaleString("en-US")} bytes`}</dd>
								</dl> : <dl className="c-dl">
									<dt>Signer</dt><dd className="t-val">{x.signer ?? "none (added by the node)"}</dd>
									<dt>Hash</dt><dd className="t-val">{x.hash}</dd>
									<dt>Arguments</dt><dd><pre className="c-raw">{x.args ? args(x.args) : "(none)"}</pre></dd>
								</dl>}
							</details>
						))}
					</section>
					<section className="c-card" data-events-list>
						<h3>Events ({b.events.length})</h3>
						{b.events.map((e: any) => <details className="c-value" key={e.i}><summary><strong>{showText(e.pallet)}.{showText(e.name)}</strong> <span className="c-dim">{e.extrinsic === null ? "block" : `extrinsic ${e.extrinsic}`}</span></summary><pre className="c-raw">{args(e.data)}</pre></details>)}
					</section>
				</>
			)}
		</>
	)
}
