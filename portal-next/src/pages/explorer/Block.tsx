import { Link, useParams } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { AccountLink, Chip, HashText, Skeleton, DataTable, ErrorBox, Kv, PageHead, Panel, Tabs, TxLink, BlockLink, WithTip } from "@/components/silt/ui"
import { amount, ago, errorWords, tidy, utc, valueText } from "@/lib/format"
import { useRead } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"

const navBtn = "border-foreground/20 hover:border-foreground/50 rounded-full border px-4 py-2 text-sm font-bold"

export const BlockPage = () => {
	const { id } = useParams({ from: "/app/block/$id" })
	const { source, head } = useSilt()
	const [tab, setTab] = useState<"tx" | "ev">("tx")
	const [chainRows, setChainRows] = useState(false)
	const ref = /^\d+$/.test(id) ? Number(id) : /^0x[0-9a-f]{64}$/i.test(id) ? id.toLowerCase() : null
	const { data: b, error, loading } = useRead<any>(source && ref !== null ? () => source.block(ref) : null, [source, ref])
	useEffect(() => { setTab("tx"); setChainRows(false) }, [id])

	if (ref === null) return <ErrorBox search>That isn’t a block number or block hash.</ErrorBox>
	if (error) return <ErrorBox>Couldn’t read this block: {error}</ErrorBox>
	if (loading || !source) return <Panel title="Block"><Skeleton rows={6} /></Panel>
	if (!b)
		return (
			<Panel title={`Block ${typeof ref === "number" ? "#" + ref.toLocaleString("en-US") : ""}`}>
				<p>
					{typeof ref === "number" && head?.best && ref > head.best
						? `Not made yet: the chain is at block ${head.best.toLocaleString("en-US")}. Blocks come every ~3 s.`
						: "No block with that number or hash on this chain."}
				</p>
			</Panel>
		)
	const final = head?.finalized !== undefined && b.height <= head.finalized
	return (
		<section className="py-4">
			<PageHead
				title={`Block #${b.height.toLocaleString("en-US")}`}
				sub={`${utc(b.time)} · ${ago(b.time)}`}
				right={
					<div className="flex gap-2">
						{b.height > 0 ? <Link to="/block/$id" params={{ id: String(b.height - 1) }} className={navBtn}>← Previous</Link> : <span aria-disabled="true" className={navBtn + " cursor-not-allowed opacity-40"}>← Previous</span>}
						{head?.best && b.height < head.best ? <Link to="/block/$id" params={{ id: String(b.height + 1) }} className={navBtn}>Next →</Link> : <WithTip text="This is the latest block"><span aria-disabled="true" className={navBtn + " cursor-not-allowed opacity-40"}>Next →</span></WithTip>}
					</div>
				}
			/>
			<Panel>
				<Kv
					rows={[
						["Status", final ? <Chip tone="ok">Confirmed: can’t be undone</Chip> : <Chip>Not yet confirmed · about {Math.max(1, b.height - (head?.finalized ?? b.height))} blocks to go</Chip>],
						["Hash", <HashText key="h" value={b.hash} />],
						["Parent", b.height > 0 ? <span key="p"><BlockLink n={b.height - 1} /> <span className="text-foreground/60 font-mono text-xs">{b.parentHash.slice(0, 10)}…</span></span> : "—"],
						["Transactions", `${b.signed} signed · ${b.extrinsics.length - b.signed} automatic`],
						["Events", String(b.events.length)],
					]}
				/>
			</Panel>
			<Panel
				className="mt-4"
				right={<Tabs label="Show" value={tab} onChange={setTab} options={[["tx", `Transactions (${b.extrinsics.length})`], ["ev", `Events (${b.events.length})`]]} />}
			>
				{tab === "tx" ? (
					<>
					<DataTable
						rows={b.extrinsics.filter((x: any) => chainRows || x.signer || false)}
						rowKey={(x: any) => x.id}
						empty={b.signed === 0 ? "No one signed a transaction in this block." : "No transactions."}
						columns={[
							{ key: "id", label: "ID", hideOnPhone: true, cell: (x: any) => <span className="font-mono text-xs">{x.id}</span> },
							{ key: "hash", label: "Hash", cell: (x: any) => <TxLink hash={x.hash} /> },
							{ key: "what", label: "What", cell: (x: any) => (x.signer ? <WithTip text={`${x.kind} ${tidy(x.summary)}`}><span className="line-clamp-2 block w-[14rem] max-w-[24rem] md:w-auto md:truncate"><b>{x.kind}</b> <span className="text-foreground/60">{tidy(x.summary)}</span></span></WithTip> : <b className="text-foreground/80">{x.kind}</b>) },
							{ key: "from", label: "From", hideOnPhone: true, cell: (x: any) => (x.signer ? <AccountLink address={x.signer} /> : <span className="text-foreground/60 text-xs">the chain</span>) },
							{ key: "fee", label: "Fee (SILT)", num: true, hideOnPhone: true, cell: (x: any) => (x.fee === null ? "—" : amount(x.fee, { dp: 4 })) },
							{ key: "ok", label: "Result", cell: (x: any) => (!x.ok ? <Chip tone="bad" title={errorWords(x.error)}>✗ failed</Chip> : x.partial ? <Chip tone="warn" title={`${x.partial.failed} of ${x.partial.total} steps failed: ${errorWords(x.partial.error)}`}>! partly failed</Chip> : <Chip tone="ok">✓ ok</Chip>) },
						]}
					/>
					{b.extrinsics.length > b.signed ? <button type="button" className="mt-3 underline" onClick={() => setChainRows((v) => !v)}>{chainRows ? "Hide automatic" : `Show automatic (${b.extrinsics.length - b.signed})`}</button> : null}
					</>
				) : (
					<DataTable
						rows={b.events}
						rowKey={(e: any) => String(e.i)}
						empty="No events."
						columns={[
							{ key: "i", label: "#", cell: (e: any) => String(e.i) },
							{ key: "x", label: "Transaction", hideOnPhone: true, cell: (e: any) => (e.extrinsic === null ? <span className="text-foreground/60 text-xs">block</span> : <Link to="/tx/$hash" params={{ hash: b.extrinsics[e.extrinsic]?.hash }} className="text-link font-mono text-xs hover:underline">{b.height}-{e.extrinsic}</Link>) },
							{ key: "name", label: "Event", cell: (e: any) => <b>{e.pallet}.{e.name}</b> },
							{ key: "data", label: "Details", cell: (e: any) => <span className="text-foreground/60 font-mono text-xs break-all">{valueText(e.data)}</span> },
						]}
					/>
				)}
			</Panel>
		</section>
	)
}
