import { Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { HistoryFrom } from "@/components/silt/HistoryFrom"
import { ActionButton, BlockLink, Chip, DataTable, Empty, ErrorBox, PageHead, Panel, Skeleton, Tabs, When, WithTip } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, localTime } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"

const KINDS: Record<string, (k: string) => boolean> = {
	all: () => true,
	trades: (k) => /swap|buy|sell/i.test(k),
	orders: (k) => /order/i.test(k),
	received: (k) => /received/i.test(k),
	staking: (k) => /stake|nominat|reward|unstake/i.test(k),
	subnets: (k) => /subnet/i.test(k),
}
const LABEL: Record<string, string> = { "awaiting-approval": "waiting for approval", submitted: "submitted", "in-block": "in a block · confirming", final: "confirmed", failed: "failed", rejected: "not sent", dropped: "dropped" }

// The connected account's transactions, newest first, with where each one stands.
export const ActivityPage = () => {
	const { source, walletState: w, wallet, head } = useSilt()
	const address = w.status === "connected" ? w.address : undefined
	const [filter, setFilter] = useState("all")
	const nav = useNavigate()
	const whenMs = (r: any) => r.time ?? (r.block && head?.best ? Date.now() - (head.best - r.block) * (source?.blockMs ?? 3000) : null)
	const NAMES: Record<string, string> = { trades: "trades", orders: "order", received: "received", staking: "staking", subnets: "subnet" }
	// A new set of rows is asked for about every 10 blocks, so a fresh transaction shows up without a reload.
	const tick = head?.finalized ? Math.floor(head.finalized / 10) : 0
	const act = useRead<any[]>(address && source?.activity ? () => source.activity(address) : null, [source, address], { refreshOn: tick })
	if (!address)
		return (
			<section className="py-4">
				<PageHead title="Activity" sub="Transactions signed by this account, newest first." />
				<Panel>
					<Empty>
						<p>Connect Silt Wallet to see your activity.</p>
						<div className="mt-4 flex justify-center"><ActionButton onClick={() => wallet?.connect()} disabled={!source || w.status === "connecting"}>{w.status === "connecting" ? "Connecting…" : "Connect Silt Wallet"}</ActionButton></div>
					</Empty>
				</Panel>
			</section>
		)
	const rows = (act.data ?? []).map((r: any) => ({ ...r, status: r.status === "in-block" && r.block && head?.finalized && r.block <= head.finalized ? "final" : r.status })).filter((r: any) => KINDS[filter]!(r.kind))
	return (
		<section className="py-4">
			<PageHead title="Activity" sub="Transactions this account sent or received, newest first." right={<div className="min-w-0 max-w-full [mask-image:linear-gradient(to_right,black_90%,transparent)] md:[mask-image:none]"><Tabs label="Filter activity" value={filter} onChange={setFilter} options={[["all", "All"], ["trades", "Trades"], ["orders", "Orders"], ["received", "Received"], ["staking", "Staking"], ["subnets", "Subnets"]]} /></div>} />
			<HistoryFrom className="text-foreground/60 mb-3 text-sm" />
			{act.error ? <ErrorBox>Your activity couldn’t be loaded. It will try again as new blocks arrive.</ErrorBox> : null}
			<Panel>
				{act.loading && !act.data ? <Skeleton rows={8} /> : act.data === null && !act.error ? <Empty>{source?.indexer ? "Loading…" : "Account history appears when the indexer is running."}</Empty> : act.data ? (
					<DataTable
						rows={rows}
						rowKey={(r: any, i) => r.hash ?? String(i)}
						empty={filter === "all" ? "Nothing here yet." : <>No {NAMES[filter]} transactions yet. <button type="button" className="underline" onClick={() => setFilter("all")}>Show all</button></>}
						onRowClick={(r: any) => r.hash && nav({ to: "/tx/$hash", params: { hash: r.hash } })}
						columns={[
							{ key: "kind", label: "What", cell: (r: any) => <span>{r.hash ? <Link to="/tx/$hash" params={{ hash: r.hash }} className="font-bold hover:underline focus-visible:underline">{r.kind}</Link> : <b>{r.kind}</b>}<span className="text-foreground/60 block text-xs md:hidden">{whenMs(r) ? <When ms={whenMs(r)} /> : null}</span></span> },
							{ key: "when", label: "When", hideOnPhone: true, cell: (r: any) => (whenMs(r) ? <WithTip text={localTime(whenMs(r))}><span><When ms={whenMs(r)} /></span></WithTip> : "—") },
							{ key: "summary", label: "Details", cell: (r: any) => <span className="text-foreground/70 whitespace-normal">{r.summary}</span> },
							{ key: "change", label: "Change", num: true, cell: (r: any) => (r.change?.length ? <span className="inline-flex flex-col items-end">{r.change.map((c: any) => { const g = BigInt(c.amount), up = g > 0n; return <span key={c.asset} className={up ? "text-up" : "text-down"}>{up ? "+" : "−"}{amount(up ? g : -g, { dp: 4 })} {c.asset}</span> })}</span> : <span className="text-foreground/40">—</span>) },
							{ key: "fee", label: "Fee (SILT)", num: true, hideOnPhone: true, cell: (r: any) => (r.fee === null || r.fee === undefined ? "—" : amount(r.fee, { dp: 4 })) },
							{ key: "block", label: "Block", num: true, hideOnPhone: true, cell: (r: any) => (r.block ? <BlockLink n={r.block} /> : "—") },
							{ key: "status", label: "Status", cell: (r: any) => <Chip tone={r.status === "final" ? "ok" : /failed|dropped|rejected/.test(r.status) ? "warn" : "neutral"}>{LABEL[r.status] ?? r.status}</Chip> },
							{ key: "hash", label: "Transaction", hideOnPhone: true, cell: (r: any) => (r.hash ? <span className="font-mono text-xs">{r.hash.slice(0, 8)}…{r.hash.slice(-6)}</span> : "") },
						]}
					/>
				) : null}
			</Panel>
		</section>
	)
}
