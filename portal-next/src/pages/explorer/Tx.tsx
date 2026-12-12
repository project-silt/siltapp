import { useParams } from "@tanstack/react-router"
import { useState } from "react"
import { AccountLink, BlockLink, Chip, CopyButton, ErrorBox, HashText, Kv, PageHead, Panel, Raw, Skeleton } from "@/components/silt/ui"
import { amount, ago, humanName, plainParts, rawJson, utc } from "@/lib/format"
import { useRead } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"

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
	const { source, head } = useSilt()
	const [all, setAll] = useState(false)
	const { data, error, loading } = useRead<any>(source && valid ? () => findTx(source, hash) : null, [source, hash])

	if (!valid) return <ErrorBox search>A transaction hash is 0x followed by 64 hex digits.</ErrorBox>
	if (error) return <ErrorBox>Couldn’t look this up: {error}</ErrorBox>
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
			</Panel>
		)
	const { b, x } = data
	const final = head?.finalized !== undefined && b.height <= head.finalized
	const evs = b.events.filter((e: any) => e.extrinsic === x.idx)
	return (
		<section className="py-4">
			<PageHead title={x.kind} sub={x.summary} />
			<Panel>
				<Kv
					rows={[
						["Result", x.ok ? <Chip tone="ok">succeeded</Chip> : <Chip tone="bad">failed: {x.error}</Chip>],
						["Status", final ? <Chip tone="ok">Confirmed: can’t be undone</Chip> : <Chip>In a block, not yet confirmed</Chip>],
						["Hash", <HashText key="h" value={x.hash} />],
						["Block", <span key="b"><BlockLink n={b.height} /> <span className="text-foreground/60">· transaction {x.id} · {utc(b.time)} ({ago(b.time)})</span></span>],
						["From", x.signer ? <span key="f"><span className="hidden md:inline"><AccountLink address={x.signer} label={x.signer} /></span><span className="md:hidden"><AccountLink address={x.signer} /></span> <CopyButton text={x.signer} /></span> : "the chain itself"],
						["Fee", x.fee === null ? "—" : `${amount(x.fee)} SILT`],
						["Call", <span key="c" className="font-mono text-xs">{x.pallet}.{x.method}</span>],
					]}
				/>
			</Panel>
			<Panel title="Call details" className="mt-4">
				<p className="break-words">{plainParts(x.args) || "No arguments."}</p>
				<Raw label="Raw arguments" text={rawJson(x.args)} />
			</Panel>
			<Panel title={`Events (${evs.length})`} className="mt-4">
				{!evs.length ? (
					<p className="text-foreground/60 py-4 text-center">No events.</p>
				) : (
					<ul className="divide-foreground/10 divide-y">
						{evs.slice(0, all ? evs.length : 5).map((e: any) => (
							<li key={e.i} className="py-3">
								<div><b>{humanName(e.name)}</b> <span className="text-foreground/50 text-xs">{e.pallet}.{e.name}</span></div>
								<p className="text-foreground/70 mt-0.5 break-words text-sm">{plainParts(e.data)}</p>
								<Raw text={rawJson(e.data)} />
							</li>
						))}
					</ul>
				)}
				{evs.length > 5 ? (
					<button type="button" className="mt-3 underline" onClick={() => setAll((v) => !v)}>
						{all ? "Show fewer" : `Show all ${evs.length}`}
					</button>
				) : null}
			</Panel>
		</section>
	)
}
