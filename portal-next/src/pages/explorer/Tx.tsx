import { useParams } from "@tanstack/react-router"
import { AccountLink, BlockLink, Chip, CopyButton, DataTable, ErrorBox, Kv, PageHead, Panel } from "@/components/silt/ui"
import { amount, ago, utc, valueText } from "@/lib/format"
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
	const { data, error, loading } = useRead<any>(source && valid ? () => findTx(source, hash) : null, [source, hash])

	if (!valid) return <ErrorBox>A transaction hash is 0x followed by 64 hex digits.</ErrorBox>
	if (error) return <ErrorBox>Couldn’t look this up: {error}</ErrorBox>
	if (loading || !source) return <p className="text-foreground/60 py-8">Looking for the transaction…</p>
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
						["Hash", <span key="h"><span className="font-mono text-sm break-all">{x.hash}</span> <CopyButton text={x.hash} /></span>],
						["Block", <span key="b"><BlockLink n={b.height} /> <span className="text-foreground/60">· transaction {x.id} · {utc(b.time)} ({ago(b.time)})</span></span>],
						["From", x.signer ? <span key="f"><AccountLink address={x.signer} label={x.signer} /> <CopyButton text={x.signer} /></span> : "the chain itself"],
						["Fee", x.fee === null ? "—" : `${amount(x.fee)} SILT`],
						["Call", <span key="c" className="font-mono text-sm">{x.pallet}.{x.method}</span>],
					]}
				/>
			</Panel>
			<Panel title="Arguments" className="mt-4">
				<pre className="text-foreground/80 max-h-96 overflow-auto font-mono text-xs whitespace-pre-wrap break-all">{valueText(x.args, 6000, true)}</pre>
			</Panel>
			<Panel title={`Events (${evs.length})`} className="mt-4">
				<DataTable
					rows={evs}
					rowKey={(e: any) => String(e.i)}
					empty="No events."
					columns={[
						{ key: "name", label: "Event", cell: (e: any) => <b>{e.pallet}.{e.name}</b> },
						{ key: "data", label: "Details", cell: (e: any) => <span className="text-foreground/60 font-mono text-xs break-all">{valueText(e.data, 400)}</span> },
					]}
				/>
			</Panel>
		</section>
	)
}
