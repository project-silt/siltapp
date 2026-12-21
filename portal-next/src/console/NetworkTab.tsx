// Network: what chain this is and where it stands. Read-only.
import { useEffect, useState } from "react"
import { decodeTree, showText } from "@silt/lib/tree.mjs"
import { storageKeyFor } from "@silt/lib/console-state.mjs"
import type { Chain } from "./chain"

export function NetworkTab({ chain }: { chain: Chain }) {
	const [info, setInfo] = useState<any>(null)
	const [err, setErr] = useState("")
	useEffect(() => {
		let dead = false
		;(async () => {
			try {
				const [name, rv, best, fin] = await Promise.all([chain.rpc("system_chain"), chain.rpc("state_getRuntimeVersion"), chain.rpc("chain_getHeader"), chain.rpc("chain_getHeader", [chain.head.hash])])
				let validators: number | null = null
				try {
					if (chain.reg.storage.Session?.Validators) {
						const raw = await chain.rpc("state_getStorage", [storageKeyFor(chain.reg, "Session", "Validators", []).key])
						if (raw) { const n = decodeTree(chain.reg.types, chain.reg.storage.Session.Validators.value, raw).node; validators = n.k === "list" ? n.len : null }
					}
				} catch { /* shown as unknown */ }
				if (!dead) setInfo({ name, rv, best: parseInt(best.number, 16), fin: parseInt(fin.number, 16), validators })
			} catch (e: any) { if (!dead) setErr(e?.message ?? "The read failed.") }
		})()
		return () => { dead = true }
	}, [chain])
	const n = chain.net
	return (
		<section className="c-card" data-network-info>
			<h2>Network</h2>
			{err && <p className="c-bad" role="alert">{err}</p>}
			<dl className="c-dl">
				<dt>Network</dt><dd>{n.label}</dd>
				<dt>Node</dt><dd className="t-val">{n.endpoint}</dd>
				<dt>Genesis hash</dt><dd className="t-val">{n.genesis}</dd>
				{info && <>
					<dt>Chain name</dt><dd>{showText(String(info.name))}</dd>
					<dt>Runtime</dt><dd>{showText(info.rv.specName)} version {info.rv.specVersion}</dd>
					<dt>Latest block</dt><dd>#{info.best.toLocaleString("en-US")}</dd>
					<dt>Finalized block</dt><dd>#{info.fin.toLocaleString("en-US")}</dd>
					<dt>Validators</dt><dd>{info.validators ?? "unknown"}</dd>
					<dt>Pallets</dt><dd>{chain.reg.pallets.length}</dd>
				</>}
			</dl>
			{!info && !err && <p className="c-note" role="status">Reading…</p>}
		</section>
	)
}
