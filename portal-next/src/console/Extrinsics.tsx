// Extrinsics: pick a call, fill in a form made from the runtime metadata, see exactly what will be asked of Silt Wallet, send it through the wallet.
// Console builds no transaction and signs nothing. The wallet shows its own review of the exact call before anything is sent.
import { useMemo, useState } from "react"
import { showText } from "@silt/lib/tree.mjs"
import { shape, blank, blankVariant, blankCall, buildCall, listCalls, type CallInfo } from "@silt/lib/console-form.mjs"
import { isShown } from "@silt/lib/console-hide.mjs"
import hideList from "./hide-list.json"
import type { Chain } from "./chain"
import type { WalletApi, TxStatus } from "./wallet"

const grainsToSilt = (v: string) => { const a = BigInt(v), w = a / 1_000_000_000n, f = (a % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, ""); return w.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? "." + f : "") + " SILT" }
const hex = (b: Uint8Array) => "0x" + [...b].map((x) => x.toString(16).padStart(2, "0")).join("")

export function Extrinsics({ chain, wallet }: { chain: Chain; wallet: WalletApi }) {
	const reg = chain.reg, s = wallet.state
	const every = useMemo(() => listCalls(reg), [reg])
	// Calls not clearly kept in the reviewed hide-list are not offered (a convenience; Silt Wallet and the chain are the controls).
	const all = useMemo(() => every.filter((c) => isShown(hideList, c.pallet, c.method)), [every])
	const allowed = s.status === "connected" ? new Set(s.caps.calls.map((c) => c.pallet + "." + c.method)) : null
	const calls = useMemo(() => (allowed ? all.filter((c) => allowed.has(c.pallet + "." + c.method)) : all), [all, s])
	const pallets = useMemo(() => [...new Set(calls.map((c) => c.pallet))], [calls])
	const [pallet, setPallet] = useState(""), [method, setMethod] = useState("")
	const palletNow = pallets.includes(pallet) ? pallet : pallets[0] ?? ""
	const inPallet = calls.filter((c) => c.pallet === palletNow)
	const call = inPallet.find((c) => c.method === method) ?? inPallet[0]
	const key = call ? call.pallet + "." + call.method : ""
	return (
		<section className="c-card" data-extrinsics>
			<h2>Extrinsics</h2>
			<p className="c-note">Build a call here, check it, then send it through Silt Wallet. Console signs nothing and holds no keys. {every.length - all.length} calls (root, steward, wrapper and account-swap calls, among others) are hidden here. {s.status === "connected" ? `Silt Wallet offers ${calls.length} call${calls.length === 1 ? "" : "s"} on ${chain.net.label.toLowerCase()}.` : "Connect Silt Wallet in Accounts to send. You can build and preview calls without it."}</p>
			{s.status === "outdated" && <p className="c-bad" role="alert">Please update Silt Wallet. This version can’t be used with Silt Console.</p>}
			{!call ? <p className="c-note" data-no-calls>{allowed ? "Silt Wallet doesn’t offer any call to this site on this network." : "No calls found."}</p> : <>
				<div className="c-grid">
					<label>Pallet<select data-x-pallet value={palletNow} onChange={(e) => { setPallet(e.target.value); setMethod("") }}>{pallets.map((p) => <option key={p} value={p}>{showText(p)}</option>)}</select></label>
					<label>Call<select data-x-call value={call.method} onChange={(e) => setMethod(e.target.value)}>{inPallet.map((c) => <option key={c.method} value={c.method}>{showText(c.method)}</option>)}</select></label>
				</div>
				{call.docs && <p className="c-docs" data-x-docs>{showText(call.docs.slice(0, 600))}</p>}
				<CallForm key={key} chain={chain} call={call} wallet={wallet} />
			</>}
		</section>
	)
}

function CallForm({ chain, call, wallet }: { chain: Chain; call: CallInfo; wallet: WalletApi }) {
	const reg = chain.reg, s = wallet.state
	const [drafts, setDrafts] = useState<any[]>(() => blankCall(reg, call))
	const [account, setAccount] = useState("")
	const [log, setLog] = useState<TxStatus[]>([]), [busy, setBusy] = useState(false)
	let built: { args: Record<string, any>; bytes: Uint8Array } | null = null, problem = ""
	try { built = buildCall(reg, call, drafts) } catch (e: any) { problem = String(e?.message ?? "Check the form.") }
	const accounts = s.status === "connected" ? s.accounts : []
	const from = accounts.find((a) => a.address === account)?.address ?? accounts[0]?.address
	const knownNet = s.status === "connected" && !!s.network?.genesisHash, sameNet = knownNet && s.network!.genesisHash!.toLowerCase() === chain.net.genesis.toLowerCase()
	const why = s.status !== "connected" ? "Connect Silt Wallet in the Accounts tab to send." : !from ? "Silt Wallet isn’t sharing an account with this site." : !knownNet ? "Silt Wallet didn’t say which network it is on." : !sameNet ? "Silt Wallet is on a different network from this page." : problem ? "Fix the form first." : ""
	async function send() {
		if (!built || !from || why) return
		setBusy(true); setLog([])
		await wallet.submit({ address: from, genesisHash: chain.net.genesis, call: { pallet: call.pallet, method: call.method, args: built.args } }, (st) => setLog((l) => [...l, st]))
		setBusy(false)
	}
	return (
		<>
			{call.fields.length === 0 && <p className="c-note">This call takes no arguments.</p>}
			{call.fields.map((f, i) => <Field key={f.name} chain={chain} id={f.type} name={f.name} typeName={f.typeName} docs={f.docs} draft={drafts[i]} onChange={(d: any) => setDrafts((all) => all.map((x, j) => (j === i ? d : x)))} depth={0} />)}
			<div className="c-card inner" data-x-preview>
				<h3>Preview</h3>
				{problem ? <p className="c-bad" role="alert" data-x-problem>{showText(problem)}</p> : <>
					<dl className="c-dl"><dt>Call</dt><dd>{showText(call.pallet)}.{showText(call.method)}</dd>
						<dt>Arguments</dt><dd><pre className="t-val c-pre" data-x-args>{showText(JSON.stringify(built!.args, null, 2))}</pre></dd>
						<dt>Call bytes</dt><dd className="t-val" data-x-bytes>{hex(built!.bytes)}</dd></dl>
					<p className="c-note">This is Console’s reading of the call. Silt Wallet shows its own review of the exact call, with the fee, and you approve it there.</p></>}
			</div>
			{accounts.length > 1 && <label>Send from<select data-x-from value={from} onChange={(e) => setAccount(e.target.value)}>{accounts.map((a) => <option key={a.address} value={a.address}>{showText(a.name ?? "Account")} · {showText(a.address)}</option>)}</select></label>}
			<div className="c-actions"><button className="c-btn" data-x-send disabled={!!why || busy} onClick={send}>{busy ? "Waiting for Silt Wallet…" : "Send with Silt Wallet"}</button></div>
			{why && <p className="c-note" data-x-why>{why}</p>}
			{log.length > 0 && <Status log={log} />}
		</>
	)
}

function Status({ log }: { log: TxStatus[] }) {
	const last = log[log.length - 1]!
	const word: Record<string, string> = { "awaiting-approval": "Waiting for your approval in Silt Wallet", submitted: "Sent to the network", "in-block": "In a block (not final yet)", final: "Final", failed: "Failed", rejected: "You declined in Silt Wallet", dropped: "The network didn’t include it. Nothing was spent." }
	return (
		<div className="c-card inner" data-x-status={last.status}>
			<h3>{word[last.status] ?? showText(last.status)}</h3>
			<ol className="c-steps">{log.map((st, i) => <li key={i}>{word[st.status] ?? showText(st.status)}</li>)}</ol>
			<dl className="c-dl">
				{last.txHash && <><dt>Transaction</dt><dd className="t-val">{showText(last.txHash)}</dd></>}
				{last.blockNumber !== undefined && <><dt>Block</dt><dd>#{Number(last.blockNumber).toLocaleString("en-US")} {last.blockHash && <span className="t-val c-dim">{showText(last.blockHash)}</span>}</dd></>}
				{last.fee && /^\d+$/.test(last.fee) && <><dt>Fee</dt><dd>{grainsToSilt(last.fee)}</dd></>}
				{last.error && <><dt>Problem</dt><dd className="c-bad" role="alert">{showText(last.error.code)}{last.error.message ? ": " + showText(last.error.message) : ""}</dd></>}
				{last.events && last.events.length > 0 && <><dt>Events</dt><dd><pre className="t-val c-pre">{showText(JSON.stringify(last.events, null, 2).slice(0, 4000))}</pre></dd></>}
			</dl>
		</div>
	)
}

// One input for one type. `draft` is what the form holds; changing it hands back a new draft.
function Field({ chain, id, name, typeName, docs, draft, onChange, depth, unit }: { chain: Chain; id: number; name: string; typeName?: string; docs?: string; draft: any; onChange: (d: any) => void; depth: number; unit?: string }) {
	const reg = chain.reg, sh = shape(reg.types, id, reg.call), label = showText(name.replace(/_/g, " "))
	const doc = docs ? <span className="c-dim"> {showText(docs.slice(0, 240))}</span> : null
	if (draft && typeof draft === "object" && "unsupported" in draft) return <p className="c-note" data-x-unsupported>{label}: {showText(String(draft.unsupported))}</p>
	switch (sh.k) {
		case "wrap": return <Field chain={chain} id={sh.inner} name={name} typeName={typeName} docs={docs} draft={draft} onChange={onChange} depth={depth + 1} unit={sh.unit ?? unit} />
		case "bool": return <label className="c-check"><span><input type="checkbox" data-x-field={name} checked={draft === true} onChange={(e) => onChange(e.target.checked)} /> {label}</span>{doc}</label>
		case "text": return <label><span>{label}{doc}</span><input data-x-field={name} value={draft} onChange={(e) => onChange(e.target.value)} /></label>
		case "account": return <label><span>{label} (Silt address){doc}</span><input data-x-field={name} value={draft} spellCheck={false} autoComplete="off" onChange={(e) => onChange(e.target.value)} /></label>
		case "int": {
			// A SILT reading only for a SILT-typed amount; an alpha amount is labelled alpha and gets no SILT reading.
			const u = sh.unit ?? unit, text = String(draft).trim(), reading = u === "silt" && /^\d+$/.test(text) ? grainsToSilt(text) : ""
			return <label><span>{label} <span className="c-dim">({u === "alpha" ? "alpha amount, in grains" : u === "silt" ? "SILT amount, in grains" : sh.prim === "compact" ? "number" : sh.prim})</span>{doc}</span><input data-x-field={name} inputMode="numeric" value={draft} onChange={(e) => onChange(e.target.value)} />{reading && <span className="c-dim" data-x-reading>= {reading}</span>}</label>
		}
		case "bytes": return <label><span>{label}{sh.len ? ` (${sh.len} bytes)` : ""}{doc}</span><span className="c-row"><select aria-label={label + " format"} value={draft.mode} onChange={(e) => onChange({ ...draft, mode: e.target.value })}><option value="hex">Hex</option><option value="text" disabled={!!sh.len}>Text</option></select><input data-x-field={name} spellCheck={false} placeholder={draft.mode === "hex" ? "0x…" : ""} value={draft.text} onChange={(e) => onChange({ ...draft, text: e.target.value })} /></span></label>
		case "option": return (
			<fieldset className="c-set"><legend><label className="c-check"><input type="checkbox" data-x-field={name + ":set"} checked={draft.on} onChange={(e) => onChange({ on: e.target.checked, v: e.target.checked ? blank(reg.types, sh.inner, reg.call) : null })} /> {label} (optional)</label></legend>{doc}
				{draft.on && <Field chain={chain} id={sh.inner} name={name} typeName={typeName} draft={draft.v} depth={depth + 1} onChange={(v) => onChange({ on: true, v })} />}</fieldset>)
		case "enum": {
			const v = sh.variants[draft.variant]
			return (
				<fieldset className="c-set"><legend>{label}</legend>{doc}
					<select data-x-field={name} aria-label={label} value={draft.variant} onChange={(e) => onChange(blankVariant(reg.types, id, reg.call, Number(e.target.value)))}>{sh.variants.map((x: any, i: number) => <option key={x.index} value={i}>{showText(x.name)}</option>)}</select>
					{v.fields.map((f: any, i: number) => <Field key={draft.variant + ":" + i} chain={chain} id={f.type} name={v.fields.length === 1 && f.name === "0" ? v.name : f.name} typeName={f.typeName} draft={draft.fields[i]} depth={depth + 1} onChange={(d) => onChange({ ...draft, fields: draft.fields.map((x: any, j: number) => (j === i ? d : x)) })} />)}
				</fieldset>)
		}
		case "struct": return <fieldset className="c-set"><legend>{label}</legend>{doc}{sh.fields.map((f: any, i: number) => <Field key={i} chain={chain} id={f.type} name={f.name} typeName={f.typeName} draft={draft[i]} depth={depth + 1} onChange={(d) => onChange(draft.map((x: any, j: number) => (j === i ? d : x)))} />)}</fieldset>
		case "tuple": return <fieldset className="c-set"><legend>{label}</legend>{sh.items.map((ty: number, i: number) => <Field key={i} chain={chain} id={ty} name={String(i + 1)} draft={draft[i]} depth={depth + 1} onChange={(d) => onChange(draft.map((x: any, j: number) => (j === i ? d : x)))} />)}</fieldset>
		case "list": return (
			<fieldset className="c-set"><legend>{label} ({draft.length})</legend>{doc}
				{draft.map((d: any, i: number) => <div key={i} className="c-row"><Field chain={chain} id={sh.item} name={`${name} ${i + 1}`} draft={d} depth={depth + 1} onChange={(nd) => onChange(draft.map((x: any, j: number) => (j === i ? nd : x)))} />{!sh.len && <button className="c-btn ghost" onClick={() => onChange(draft.filter((_: any, j: number) => j !== i))}>Remove</button>}</div>)}
				{!sh.len && draft.length < 64 && <button className="c-btn ghost" data-x-add={name} onClick={() => onChange([...draft, blank(reg.types, sh.item, reg.call)])}>Add</button>}
			</fieldset>)
		default: return <p className="c-note" data-x-unsupported>{label}: {showText(String(sh.why ?? "can’t be entered here"))}</p>
	}
}
