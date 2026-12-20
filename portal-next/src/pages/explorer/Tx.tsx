import { useParams } from "@tanstack/react-router"
import { useState } from "react"
import { AccountLink, Ago, BlockLink, Chip, AddressCopy, CopyButton, ErrorBox, HashText, Kv, PageHead, Panel, Raw, Skeleton } from "@/components/silt/ui"
import { amount, errorWords, humanName, plainParts, rawJson, tidy, localTime } from "@/lib/format"
import { useRead } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"
import { shownHeight, useHeightOffset, v1BlockUrl } from "@/lib/heights"

async function findTx(source: any, hash: string) {
	// The indexer knows every signed transaction; recent blocks are checked too, so a transaction
	// from the last few seconds shows before the indexer has it.
	const where = await source.tx?.(hash).catch(() => null)
	if (where) {
		const b = await source.block(where.block)
		const x = b?.extrinsics.find((e: any) => e.hash === hash)
		if (x) return { b, x }
	}
	for (const rb of await source.blocks(30).catch(() => [])) {
		const x = rb.extrinsics.find((e: any) => e.hash === hash)
		if (x) return { b: rb, x }
	}
	return null
}

export const TxPage = () => {
	const { hash: raw } = useParams({ from: "/app/tx/$hash" })
	const hash = raw.toLowerCase()
	const valid = /^0x[0-9a-f]{64}$/.test(hash)
	const { source, head, markets } = useSilt()
	const off = useHeightOffset()
	const tickers = new Map<number, string>((markets ?? []).filter((m: any) => m.ticker).map((m: any) => [m.netuid, m.ticker]))
	const [all, setAll] = useState(false)
	const { data, error, loading, retry } = useRead<any>(source && valid ? () => findTx(source, hash) : null, [source, hash])

	if (!valid) return <ErrorBox search>A transaction hash is 0x followed by 64 hex digits.</ErrorBox>
	if (error) return <ErrorBox onRetry={retry}>Couldn’t look this up: {error}</ErrorBox>
	if (loading || !source) return <Panel title="Transaction"><Skeleton rows={7} /></Panel>
	if (!data)
		return (
			<Panel title="Transaction">
				<p className="font-mono text-sm break-all">{hash}</p>
				<p className="mt-3">
					{source.indexer
						? "Not found. A transaction shows here once it’s in a block; if it was just sent, wait a few seconds and reload."
						: "Not found in the latest blocks."}
				</p>
				{off > 0 ? <p className="mt-2">Not on this chain? A block or transaction from the first Silt chain is in <a className="text-link underline" href={v1BlockUrl(hash)}>the first chain’s explorer</a>.</p> : null}
			</Panel>
		)
	const { b, x } = data
	const final = head?.finalized !== undefined && b.height <= head.finalized
	const mine = b.events.filter((e: any) => e.extrinsic === x.idx)
	// Fee bookkeeping (Withdraw, Deposit, fee paid) is one line; the events that say what happened come first.
	const isFee = (e: any) => /^(Withdraw|Deposit|TransactionFeePaid)$/.test(e.name)
	const feeEvs = mine.filter(isFee)
	const head1 = (e: any) => (/^(OfferPlaced|Trade)$/.test(e.name) ? 0 : 1)
	const leafText = (v: any): string => (typeof v === "string" ? v : v && typeof v === "object" ? leafText(Object.values(v)[Object.values(v).length - 1]) : String(v ?? ""))
	const isNoise = (e: any) => e.name === "ItemCompleted"
	const evs = mine.filter((e: any) => !isFee(e) && !isNoise(e)).sort((a: any, c: any) => head1(a) - head1(c))
	// An order's "amount" is SILT to spend on a buy and subnet tokens on a sell.
	const a: any = x.args ?? {}
	const orderCall = x.pallet === "OrderBook" && (x.method === "place_offer" || x.method === "update_offer")
	const unitFor = a.side === "Buy" ? "SILT" : a.netuid !== undefined ? "SN" + a.netuid : ""
	const callText = orderCall && a.amount !== undefined && a.amount !== null
		? plainParts({ ...a, amount: undefined }).replace(/^/, "") + (plainParts({ ...a, amount: undefined }) ? " · " : "") + `${a.side === "Buy" ? "spend" : "sell"} ${amount(BigInt(a.amount), { dp: 4 })} ${unitFor}`
		: plainParts(x.args)
	return (
		<section className="py-4">
			<PageHead title={x.kind} sub={tidy(x.summary, tickers)} />
			<Panel>
				<Kv
					rows={[
						["Result", !x.ok ? <Chip tone="bad">failed: {errorWords(x.error)}</Chip> : x.partial ? <span key="r"><Chip tone="warn">partly failed</Chip> <span className="text-foreground/70 ml-1">{x.partial.failed} of {x.partial.total} steps failed: {errorWords(x.partial.error)}</span></span> : <Chip tone="ok">succeeded</Chip>],
						["Status", final ? <Chip tone="ok">Confirmed: can’t be undone</Chip> : <Chip>In a block, not yet confirmed</Chip>],
						["Hash", <HashText key="h" value={x.hash} />],
						["Block", <span key="b"><BlockLink n={b.height} /> <span className="text-foreground/60">· transaction {`${shownHeight(b.height, off)}-${x.idx}`} · {localTime(b.time)} (<Ago ms={b.time} />)</span></span>],
						["From", x.signer ? <span key="f"><span className="hidden md:inline"><AccountLink address={x.signer} label={x.signer} /></span><span className="md:hidden"><AccountLink address={x.signer} /></span> <AddressCopy address={x.signer} /></span> : "the chain itself"],
						["Fee", x.fee === null ? "—" : `${amount(x.fee)} SILT`],
					]}
				/>
			</Panel>
			<Panel title="What it did" className="mt-4">
				{x.method.endsWith("batch") || x.method === "batch_all" ? (
					<ul className="mb-1 list-disc pl-5">
						{Object.entries(((a.calls ?? []) as any[]).reduce((m: Record<string, number>, c: any) => { const p = Object.keys(c)[0]!; const k = humanName(p) + ": " + humanName(Object.keys(c[p])[0]!).toLowerCase(); m[k] = (m[k] ?? 0) + 1; return m }, {})).map(([k, n]) => <li key={k}>{k}{(n as number) > 1 ? ` ×${n}` : ""}</li>)}
					</ul>
				) : <p className="break-words">{tidy(callText, tickers) || "No arguments."}</p>}
				<Raw label="Raw arguments" text={rawJson(x.args)} />
			</Panel>
			<Panel title={`What happened (${evs.length})`} className="mt-4">
				{!evs.length ? (
					<p className="text-foreground/60 py-4 text-center">No events.</p>
				) : (
					<ul className="divide-foreground/10 divide-y">
						{evs.slice(0, all ? evs.length : 5).map((e: any) => (
							<li key={e.i} className="py-3">
								<div><b>{e.name === "ItemFailed" ? "Step failed" : humanName(e.name)}</b></div>
								<p className="text-foreground/70 mt-0.5 break-words text-sm">{e.name === "ItemFailed" ? "Reason: " + errorWords(leafText(e.data)) : tidy(plainParts(e.data), tickers)}</p>
								<Raw text={rawJson(e.data)} />
							</li>
						))}
					</ul>
				)}
				{feeEvs.length ? <p className="text-foreground/60 border-foreground/10 mt-1 border-t pt-3 text-sm">Fee: {x.fee === null || x.fee === undefined ? "—" : `${amount(x.fee)} SILT`}</p> : null}
				{evs.length > 5 ? (
					<button type="button" className="mt-3 underline" onClick={() => setAll((v) => !v)}>
						{all ? "Show fewer" : `Show all ${evs.length}`}
					</button>
				) : null}
			</Panel>
			<details className="text-foreground/60 mt-4 text-sm">
				<summary className="cursor-pointer">Technical details</summary>
				<p className="mt-2 font-mono text-xs break-all">Call: {x.pallet}.{x.method}</p>
				{mine.some(isNoise) ? <p className="mt-1">{mine.filter(isNoise).length} batch step{mine.filter(isNoise).length === 1 ? "" : "s"} completed.</p> : null}
				{evs.length ? <p className="mt-1 font-mono text-xs break-all">Events: {evs.map((e: any) => e.pallet + "." + e.name).join(", ")}</p> : null}
			</details>
		</section>
	)
}
