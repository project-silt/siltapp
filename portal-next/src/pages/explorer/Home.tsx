import { useEffect, useState } from "react"
import { Button } from "@/ui/atoms/Button"
import { AccountLink, BlockLink, Chip, DataTable, PageHead, Panel, Skeleton, Stat, Tip, TxLink, When, WithTip } from "@/components/silt/ui"
import { ExplorerTabs } from "@/components/silt/ExplorerTabs"
import { SearchBox } from "@/components/silt/SearchBox"
import { useNow } from "@/lib/clock"
import { confirmedAt } from "@/lib/confirmed"
import { compact, int } from "@/lib/format"
import { useBlocks } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"
import { V1_EXPLORER_URL } from "@silt/config.mjs"

/** Always `n` rows, so the table keeps its height whatever the number of transactions in the latest blocks. */
const padRows = (rows: any[], n: number): any[] => [...rows, ...Array.from({ length: Math.max(0, n - rows.length) }, (_, i) => ({ blank: true, first: !rows.length && i === 0 }))]

/** "about 45 s ago", counted from the newest confirmed block's own time against the page's one clock. Only turns to a warning past two minutes. */
const ConfirmedAgo = ({ finalized, best, blocks }: { finalized: number; best?: number; blocks: any[] | null }) => {
	const now = useNow()
	// The confirmed block's own time; when it is older than the list, the newest block's time less 3 s a block; with no list yet, the block count.
	const at = confirmedAt(finalized, best, blocks)
	if (!at) return best && best > finalized ? <>{int(best - finalized)} blocks behind</> : null
	const s = Math.max(0, Math.round((now - at) / 1000))
	const late = s > 120
	return <span className={late ? "text-warn font-bold" : undefined}>{s < 60 ? `about ${s} s ago` : `about ${Math.floor(s / 60)} min ago`}{late ? " · confirmations are slow" : ""}</span>
}

// Explorer home, in Taostats' explorer layout (stats row, then latest blocks and transactions),
// with the plain-language labels from the current portal.
export const ExplorerHome = () => {
	const { source, head } = useSilt()
	const blocks = useBlocks()
	const [issuance, setIssuance] = useState<bigint | null | undefined>(undefined)
	const [staking, setStaking] = useState<any | null | undefined>(undefined)
	useEffect(() => {
		if (!source) return
		source.totalIssuance?.().then(setIssuance, () => setIssuance(null))
		source.staking?.().then(setStaking, () => setStaking(null))
	}, [source])

	const [more, setMore] = useState(false)
	const shown = more ? 20 : 10
	const gaps = (blocks ?? [])
		.slice(0, 20)
		.map((b, i, a) => (i ? (a[i - 1].time - b.time) / (a[i - 1].height - b.height) / 1000 : null))
		.filter((x): x is number => !!x && x > 0)
	const avg = gaps.length ? gaps.reduce((s, x) => s + x, 0) / gaps.length : null
	const txs = (blocks ?? []).flatMap((b) => b.extrinsics.filter((x: any) => x.signer).map((x: any) => ({ ...x, block: b.height, time: b.time }))).slice(0, 20)

	return (
		<section className="py-4">
			<PageHead title="Explorer" sub={`Blocks, transactions and accounts on ${source?.label ?? "Silt"}, live.`} />
			<ExplorerTabs current="/explorer" />
			<SearchBox />
			<dl className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
				<Stat label="Latest block" tip="The newest block on the network. A block is a batch of transactions, added about every 3 seconds." value={head?.best ? <BlockLink n={head.best} /> : head ? "—" : undefined} note={blocks?.[0] ? <When ms={blocks[0].time} /> : null} />
				<Stat label="Confirmed" tip="The newest block that can never be undone. Anything up to this block is permanent." value={head?.finalized ? <BlockLink n={head.finalized} /> : head ? "—" : undefined} note={head?.finalized ? <ConfirmedAgo finalized={head.finalized} best={head.best} blocks={blocks} /> : null} />
				<Stat label="Time per block" tip="The average gap between the latest blocks. The aim is one block every 3 seconds." value={avg === null ? (blocks ? "—" : undefined) : `${avg.toFixed(1)} s`} />
				<Stat label="SILT issued" tip="All the SILT that exists." value={issuance === undefined ? undefined : issuance === null ? "—" : <>{compact(issuance)}<span className="text-foreground/60 text-sm font-normal"> SILT</span></>} />
				<Stat label="Staked" tip="SILT that people have locked behind validators to help run the network and earn rewards." value={staking === undefined ? undefined : staking ? <>{compact(staking.totalStaked)}<span className="text-foreground/60 text-sm font-normal"> SILT</span></> : "—"} />
			</dl>
			<div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
				<Panel title="Latest blocks" right={<span className="text-foreground/60 text-xs">{head?.finalized ? `confirmed up to #${(head.finalized + (source?.heightOffset ?? 0)).toLocaleString("en-US")}` : ""}</span>}>
					{blocks === null ? (
						<Skeleton rows={10} />
					) : (
						<DataTable
							rows={blocks.slice(0, shown)}
							fixed
							rowKey={(_b, i) => String(i)} /* rows keep their place: a new block rewrites the rows in place, so nothing moves */
							empty="No blocks yet."
							columns={[
								{ key: "h", width: "28%", label: "Block", cell: (b) => <BlockLink n={b.height} /> },
								{ key: "age", width: "28%", label: "Age", cell: (b) => <span className="inline-block min-w-[5.5rem] tabular-nums"><When ms={b.time} /></span> },
								{ key: "tx", width: "24%", label: "Transactions", num: true, cell: (b) => <span className="inline-block min-w-[3ch] text-right">{String(b.signed)}</span> },
								{ key: "ev", width: "20%", label: "Events", num: true, hideOnPhone: true, cell: (b) => <span className="inline-block min-w-[3ch] text-right">{String(b.events.length)}</span> },
							]}
						/>
					)}
				</Panel>
				<Panel title="Latest transactions" right={<span className="text-foreground/60 text-sm">signed by accounts</span>}>
					{blocks === null ? (
						<Skeleton rows={10} />
					) : (
						<DataTable
							rows={padRows(txs.slice(0, shown), shown)}
							fixed
							rowKey={(_x, i) => String(i)}
							empty="No signed transactions in the latest blocks."
							columns={[
								{ key: "hash", width: "30%", label: "Transaction", cell: (x) => (x.blank ? (x.first ? <span className="text-foreground/60">No signed transactions in the latest blocks.</span> : null) : <TxLink hash={x.hash} />) },
								{ key: "what", width: "36%", label: "What", cell: (x) => x.blank ? null : (<WithTip focusable text={`${x.kind} ${x.summary ?? ""}`.trim()}><span tabIndex={0} className="line-clamp-2 block w-[14rem] max-w-[24rem] cursor-help md:w-auto md:truncate"><b>{x.kind}</b> <span className="text-foreground/60">{x.summary}</span></span></WithTip>) },
								{ key: "from", width: "26%", label: "From", hideOnPhone: true, cell: (x) => (x.blank ? null : <AccountLink address={x.signer} />) },
								{ key: "ok", width: "8%", label: "", cell: (x) => (x.blank ? null : x.ok ? <WithTip text="Succeeded"><span className="text-foreground/40">✓</span></WithTip> : <Chip tone="bad" title={x.error}>failed</Chip>) },
							]}
						/>
					)}
				</Panel>
			</div>
			<div className="mt-4 flex justify-center"><Button variant="outlined" onClick={() => setMore((m) => !m)}>{more ? "Show fewer" : "Show 20"}</Button></div>
			<p className="text-foreground/60 mt-4 text-sm">
				<Tip label="The first Silt chain" text="Blocks and accounts from the first Silt chain are in the Archive." />: <a className="text-link hover:underline" href={V1_EXPLORER_URL}>Archive</a>
			</p>
		</section>
	)
}
