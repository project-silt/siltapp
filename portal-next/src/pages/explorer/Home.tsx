import { useEffect, useState } from "react"
import { Button } from "@/ui/atoms/Button"
import { AccountLink, BlockLink, Chip, DataTable, PageHead, Panel, Skeleton, Stat, Tip, TxLink, When, WithTip } from "@/components/silt/ui"
import { ExplorerTabs } from "@/components/silt/ExplorerTabs"
import { SearchBox } from "@/components/silt/SearchBox"
import { amount, int } from "@/lib/format"
import { useBlocks } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"
import { V1_EXPLORER_URL } from "@silt/config.mjs"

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
				<Stat label="Confirmed" tip="The newest block that can never be undone. Anything up to this block is permanent." value={head?.finalized ? <BlockLink n={head.finalized} /> : head ? "—" : undefined} note={head?.best && head.finalized ? `${int(head.best - head.finalized)} blocks behind` : null} />
				<Stat label="Time per block" tip="The average gap between the latest blocks. The aim is one block every 3 seconds." value={avg === null ? (blocks ? "—" : undefined) : `${avg.toFixed(1)} s`} />
				<Stat label="SILT issued" tip="All the SILT that exists." value={issuance === undefined ? undefined : issuance === null ? "—" : <>{amount(issuance, { dp: 2, min: 2 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></>} />
				<Stat label="Staked" tip="SILT that people have locked behind validators to help run the network and earn rewards." value={staking === undefined ? undefined : staking ? <>{amount(staking.totalStaked, { dp: 2, min: 2 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></> : "—"} />
			</dl>
			<div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
				<Panel title="Latest blocks" right={<span className="text-foreground/60 text-xs">{head?.finalized ? `confirmed up to #${head.finalized.toLocaleString("en-US")}` : ""}</span>}>
					{blocks === null ? (
						<Skeleton rows={10} />
					) : (
						<DataTable
							rows={blocks.slice(0, shown)}
							rowKey={(b) => String(b.height)}
							empty="No blocks yet."
							columns={[
								{ key: "h", label: "Block", cell: (b) => <BlockLink n={b.height} /> },
								{ key: "age", label: "Age", cell: (b) => <When ms={b.time} /> },
								{ key: "tx", label: "Transactions", num: true, cell: (b) => String(b.signed) },
								{ key: "ev", label: "Events", num: true, hideOnPhone: true, cell: (b) => String(b.events.length) },
							]}
						/>
					)}
				</Panel>
				<Panel title="Latest transactions" right={<span className="text-foreground/60 text-sm">signed by accounts</span>}>
					{blocks === null ? (
						<Skeleton rows={10} />
					) : (
						<DataTable
							rows={txs.slice(0, shown)}
							rowKey={(x) => x.hash}
							empty="No signed transactions in the latest blocks."
							columns={[
								{ key: "hash", label: "Transaction", cell: (x) => <TxLink hash={x.hash} /> },
								{ key: "what", label: "What", cell: (x) => (<WithTip text={`${x.kind} ${x.summary ?? ""}`.trim()}><span className="line-clamp-2 block w-[14rem] max-w-[24rem] md:w-auto md:truncate"><b>{x.kind}</b> <span className="text-foreground/60">{x.summary}</span></span></WithTip>) },
								{ key: "from", label: "From", hideOnPhone: true, cell: (x) => <AccountLink address={x.signer} /> },
								{ key: "ok", label: "", cell: (x) => (x.ok ? <WithTip text="Succeeded"><span className="text-foreground/40">✓</span></WithTip> : <Chip tone="bad" title={x.error}>failed</Chip>) },
							]}
						/>
					)}
				</Panel>
			</div>
			<div className="mt-4 flex justify-center"><Button variant="outlined" onClick={() => setMore((m) => !m)}>{more ? "Show fewer" : "Show 20"}</Button></div>
			<p className="text-foreground/60 mt-4 text-sm">
				<Tip label="History before December 2026" text="Silt’s history before December 2026 lives in the Archive." />: <a className="text-link hover:underline" href={V1_EXPLORER_URL}>Archive</a>
			</p>
		</section>
	)
}
