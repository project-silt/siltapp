import { useParams } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { Amt, Chip, CopyButton, DataTable, ErrorBox, PageHead, Panel, Stat, Tabs, TxLink } from "@/components/silt/ui"
import { amount, compact, int, siltFor } from "@/lib/format"
import { useRead } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

// Any Silt address: balances, staking and its transactions. Read-only here; Portfolio is the
// connected account's own page.
export const AccountPage = () => {
	const { address } = useParams({ from: "/app/account/$address" })
	const { source, head, markets } = useSilt()
	const [acct, setAcct] = useState<any | null>(null)
	const [tab, setTab] = useState<"alpha" | "activity" | "orders">("alpha")
	useEffect(() => {
		setAcct(null)
		if (!source) return
		return source.onAccount(address, setAcct)
	}, [source, address])
	const act = useRead<any[]>(source?.activity ? () => source.activity(address) : null, [source, address])

	if (!acct && source) return <p className="text-foreground/60 py-8">Loading account…</p>
	if (!acct) return <ErrorBox>This network isn’t available.</ErrorBox>
	const staked = acct.staking?.bonded ?? 0n
	const alphaValue = acct.alpha.reduce((s: bigint, a: any) => {
		const m = markets.find((x: any) => x.netuid === a.netuid)
		return m?.last ? s + siltFor(a.free + a.staked + (a.inOrders ?? 0n), m.last) : s
	}, 0n)
	const inBuys = acct.offers.filter((o: any) => o.side === "Buy").reduce((s: bigint, o: any) => s + o.amount, 0n)
	const total = acct.stakeUnread ? null : acct.free + staked + inBuys + alphaValue
	return (
		<section className="py-4">
			<PageHead title="Account" sub={<span className="font-mono text-xs break-all">{address} <CopyButton text={address} /></span>} />
			{acct.stakeUnread ? <ErrorBox>This account’s staked alpha couldn’t be read just now, so stakes are incomplete. Nothing has been unstaked; reload to try again.</ErrorBox> : null}
			<dl className="grid grid-cols-2 gap-4 lg:grid-cols-5">
				<Stat label="Total value" tip="Free and staked SILT, SILT in orders, and alpha at each subnet’s last traded price. Alpha that has never traded adds nothing." value={total === null ? "—" : compact(total) + " SILT"} />
				<Stat label="Free" value={<Amt g={acct.free} unit="SILT" />} />
				<Stat label="Staked" tip="SILT locked behind validators to earn rewards." value={<Amt g={staked} unit="SILT" />} />
				<Stat label="Reserved" tip="SILT held by the chain, for example as order deposits." value={<Amt g={acct.reserved} unit="SILT" />} />
				<Stat label="Transactions sent" value={int(acct.nonce)} />
			</dl>
			<Panel
				className="mt-4"
				right={<Tabs label="Show" value={tab} onChange={setTab} options={[["alpha", `Subnet balances (${acct.alpha.length})`], ["activity", "Activity"], ["orders", `Open orders (${acct.offers.length})`]]} />}
			>
				{tab === "alpha" && (
					<DataTable
						rows={acct.alpha}
						rowKey={(a: any) => String(a.netuid)}
						empty="No subnet balances."
						columns={[
							{ key: "sn", label: "Subnet", cell: (a: any) => <b>{markets.find((m: any) => m.netuid === a.netuid)?.ticker ?? "SN" + a.netuid}</b> },
							{ key: "free", label: "Free", num: true, cell: (a: any) => amount(a.free, { dp: 2, min: 2 }) },
							{ key: "staked", label: "Staked", num: true, cell: (a: any) => (acct.stakeUnread ? "couldn’t be read" : amount(a.staked, { dp: 2, min: 2 })) },
							{ key: "orders", label: "In orders", num: true, hideOnPhone: true, cell: (a: any) => amount(a.inOrders ?? 0n, { dp: 2, min: 2 }) },
						]}
					/>
				)}
				{tab === "activity" &&
					(act.loading ? (
						<p className="text-foreground/60 py-6 text-center">Loading…</p>
					) : act.data === null ? (
						<p className="text-foreground/60 py-6 text-center">{source?.indexer ? "Couldn’t load this account’s history." : "Account history appears when the indexer is running."}</p>
					) : (
						<DataTable
							rows={act.data}
							rowKey={(r: any, i) => r.hash ?? String(i)}
							empty="Nothing here yet."
							columns={[
								{ key: "kind", label: "What", cell: (r: any) => <b>{r.kind}</b> },
								{ key: "summary", label: "Details", cell: (r: any) => <span className="text-foreground/70">{r.summary}</span> },
								{ key: "fee", label: "Fee (SILT)", num: true, hideOnPhone: true, cell: (r: any) => (r.fee === null || r.fee === undefined ? "—" : amount(r.fee)) },
								{ key: "block", label: "Block", num: true, hideOnPhone: true, cell: (r: any) => (r.block ? r.block.toLocaleString("en-US") : "—") },
								{ key: "st", label: "Status", cell: (r: any) => <Chip tone={r.status === "final" || (r.block && head?.finalized && r.block <= head.finalized) ? "ok" : "neutral"}>{r.status === "final" || (r.block && head?.finalized && r.block <= head.finalized) ? "confirmed" : "not yet confirmed"}</Chip> },
								{ key: "hash", label: "", cell: (r: any) => (r.hash ? <TxLink hash={r.hash} /> : "") },
							]}
						/>
					))}
				{tab === "orders" && (
					<DataTable
						rows={acct.offers}
						rowKey={(o: any) => String(o.id)}
						empty="No open orders."
						columns={[
							{ key: "id", label: "Order", cell: (o: any) => `#${o.id}` },
							{ key: "sn", label: "Subnet", cell: (o: any) => `SN${o.netuid}` },
							{ key: "side", label: "Side", cell: (o: any) => <span className={cn(o.side === "Buy" ? "text-up" : "text-down")}>{o.side === "Buy" ? "▲ Buy" : "▼ Sell"}</span> },
							{ key: "left", label: "Left", num: true, cell: (o: any) => amount(o.amount, { dp: 2, min: 2 }) },
						]}
					/>
				)}
			</Panel>
		</section>
	)
}
