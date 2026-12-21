import { Link, useParams } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { AccountStaking } from "@/components/silt/AccountStaking"
import { HistoryFrom } from "@/components/silt/HistoryFrom"
import { RoleIcons } from "@/components/silt/Roles"
import { Ago, AddressLine, Amt, Chip, DataTable, ErrorBox, PageHead, Panel, Stat, Tabs, TxLink } from "@/components/silt/ui"
import { amount, compact, int, siltFor } from "@/lib/format"
import { useRead } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"
import { shownHeight, useHeightOffset } from "@/lib/heights"
import { cn } from "@/util/cn"
import { SearchBox } from "@/components/silt/SearchBox"
import { readAddress } from "@silt/lib/address.mjs"

/** The same role icons as the Accounts list, from the indexer's row for this account. Nothing shows without the indexer or for an account the list doesn't hold. */
const AccountRoles = ({ address }: { address: string }) => {
	const { source } = useSilt()
	const r = useRead<any>(source?.accountRoles ? () => source.accountRoles(address) : null, [source, address], {})
	return r.data?.length ? <div className="mt-2"><RoleIcons roles={r.data} max={8} /></div> : null
}

// Any Silt address: balances, staking and its transactions. Read-only here; Portfolio is the
// connected account's own page.
// A mistyped address keeps the page header, says so plainly and offers the search box.
const NotAnAddress = ({ text, reason }: { text: string; reason: string }) => (
	<section className="py-4">
		<PageHead title="Account" />
		<div className="bg-card border-foreground/10 max-w-2xl rounded-lg border p-5">
			<h2 className="text-lg font-bold">That isn’t a Silt address</h2>
			<p className="text-muted-foreground mt-1 break-all text-sm">“{text.length > 80 ? text.slice(0, 80) + "…" : text}”. {reason.replace(/^That isn['’]t a Silt address\.?\s*/, "")}</p>
			<p className="text-muted-foreground mb-3 mt-3 text-sm">Search for an address, a block, a transaction or a subnet instead:</p>
			<SearchBox />
		</div>
	</section>
)

export const AccountPage = () => {
	const { address: raw } = useParams({ from: "/app/account/$address" })
	const { source } = useSilt()
	const read = readAddress(raw)
	// The mock chain's made-up 5… accounts are allowed, as in the address field.
	if (!read.ok && !(source?.kind === "mock" && /^5\w+$/.test(raw))) return <NotAnAddress text={raw} reason={read.ok ? "" : read.message} />
	return <AccountView address={read.ok ? read.account : raw} />
}

const AccountView = ({ address }: { address: string }) => {
	const { source, head, markets, error: netError } = useSilt()
	const off = useHeightOffset()
	const [acct, setAcct] = useState<any | null>(null)
	const [picked, setPicked] = useState<"alpha" | "activity" | "orders" | null>(null)
	useEffect(() => setPicked(null), [address])
	useEffect(() => {
		setAcct(null)
		if (!source) return
		return source.onAccount(address, setAcct)
	}, [source, address])
	const act = useRead<any[]>(source?.activity ? () => source.activity(address) : null, [source, address])

	// "Not available" only once the network has said so; until it is connected the page says it is loading.
	if (!acct && netError) return <ErrorBox>This network isn’t available.</ErrorBox>
	if (!acct) return <p className="text-foreground/60 py-8">Loading account…</p>
	const staked = acct.staking?.bonded ?? 0n
	const alphaValue = acct.alpha.reduce((s: bigint, a: any) => {
		const m = markets.find((x: any) => x.netuid === a.netuid)
		return m?.last ? s + siltFor(a.free + a.staked + (a.inOrders ?? 0n), m.last) : s
	}, 0n)
	// Reserved is the SILT held for open buy orders plus each order’s 0.01 SILT deposit, so it is added once, as its own tile.
	const unlocking = (acct.staking?.unlocking ?? []).reduce((s: bigint, u: any) => s + u.value, 0n) // still held by the chain until it can be withdrawn
	const total = acct.stakeUnread ? null : acct.free + staked + unlocking + acct.reserved + alphaValue
	const tab = picked ?? (acct.alpha.length ? "alpha" : acct.nonce > 0 ? "activity" : acct.offers.length ? "orders" : "alpha")
	const setTab = setPicked
	const never = acct.nonce === 0 && acct.free === 0n && staked === 0n && acct.reserved === 0n && !acct.alpha.length && !acct.offers.length
	return (
		<section className="py-4">
			<PageHead title="Account" sub={<><AddressLine address={address} /><AccountRoles address={address} /></>} />
			{never ? <p className="text-foreground/70 -mt-3 mb-4 text-[1.5rem]">This address has never been used on Silt.</p> : null}
			{acct.stakeUnread ? <ErrorBox>This account’s staked subnet tokens couldn’t be read just now, so stakes are incomplete. Nothing has been unstaked; reload to try again.</ErrorBox> : null}
			<dl className="grid grid-cols-2 gap-4 lg:grid-cols-5">
				<Stat label="Total value" tip="Free + Staked + Reserved SILT, plus subnet tokens at each subnet’s last traded price. Subnet tokens that have never traded add nothing." value={total === null ? "—" : amount(total, { dp: 2, min: 2 }) + " SILT"} note={alphaValue > 0n ? `includes ${amount(alphaValue, { dp: 2, min: 2 })} SILT of subnet tokens` : null} />
				<Stat label="Free" tip="SILT you can spend right now." value={<Amt g={acct.free} unit="SILT" />} />
				<Stat label="Staked" tip="SILT locked behind validators to earn rewards." value={<Amt g={staked} unit="SILT" />} />
				<Stat label="Reserved" tip="SILT the chain holds for you while orders are open: the money set aside for your buy orders plus a 0.01 SILT deposit on each order. It comes back when an order fills or is cancelled." value={<Amt g={acct.reserved} unit="SILT" />} />
				<Stat label="Transactions sent" value={int(acct.nonce)} />
			</dl>
			<AccountStaking address={address} staking={acct.staking} />
			<Panel
				className="mt-4"
				right={<Tabs label="Show" value={tab} onChange={setTab} options={[["alpha", `Subnet balances (${acct.alpha.length})`], ["activity", "Activity"], ["orders", `Open orders (${acct.offers.length})`]]} />}
			>
				{tab === "alpha" && (
					<DataTable
						rows={acct.alpha}
						rowKey={(a: any) => String(a.netuid)}
						empty="This account holds no subnet tokens yet."
						columns={[
							{ key: "sn", label: "Subnet", cell: (a: any) => <b>{markets.find((m: any) => m.netuid === a.netuid)?.ticker ?? "SN" + a.netuid}</b> },
							{ key: "free", label: "Free", num: true, cell: (a: any) => amount(a.free, { dp: 2, min: 2 }) },
							{ key: "staked", label: "Staked", num: true, cell: (a: any) => (acct.stakeUnread ? "couldn’t be read" : amount(a.staked, { dp: 2, min: 2 })) },
							{ key: "orders", label: "In orders", num: true, hideOnPhone: true, cell: (a: any) => amount(a.inOrders ?? 0n, { dp: 2, min: 2 }) },
						]}
					/>
				)}
				{tab === "activity" && <HistoryFrom className="text-foreground/60 mb-2 text-sm" />}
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
								{ key: "kind", label: "What", cell: (r: any) => (
									// On phones the details sit under the name, and the whole cell links to the transaction.
									r.hash ? <Link to="/tx/$hash" params={{ hash: r.hash }} className="block min-w-[11rem] whitespace-normal"><b>{r.kind}</b><span className="text-foreground/70 mt-0.5 block text-xs md:hidden">{r.summary}</span></Link> : <span className="block min-w-[11rem] whitespace-normal"><b>{r.kind}</b><span className="text-foreground/70 mt-0.5 block text-xs md:hidden">{r.summary}</span></span>
								) },
								{ key: "summary", label: "Details", hideOnPhone: true, cell: (r: any) => <span className="text-foreground/70">{r.summary}</span> },
								{ key: "fee", label: "Fee (SILT)", num: true, hideOnPhone: true, cell: (r: any) => (r.fee === null || r.fee === undefined ? "—" : amount(r.fee, { dp: 4 })) },
								{ key: "when", label: "When", cell: (r: any) => <span className="text-foreground/70 whitespace-nowrap">{r.block && head?.best ? <Ago ms={(head.time ?? Date.now()) - Math.max(0, head.best - r.block) * 3000} /> : "—"}</span> },
								{ key: "block", label: "Block", num: true, hideOnPhone: true, cell: (r: any) => (r.block ? shownHeight(r.block, off).toLocaleString("en-US") : "—") },
								{ key: "st", label: "Status", cell: (r: any) => r.status === "failed" ? <Chip tone="bad">failed</Chip> : r.partial ? <Chip tone="warn" title={`${r.partial.failed} of ${r.partial.total} steps failed`}>partly failed</Chip> : <Chip tone={r.status === "final" || (r.block && head?.finalized && r.block <= head.finalized) ? "ok" : "neutral"}>{r.status === "final" || (r.block && head?.finalized && r.block <= head.finalized) ? "confirmed" : "not yet confirmed"}</Chip> },
								{ key: "hash", label: "", hideOnPhone: true, cell: (r: any) => (r.hash ? <TxLink hash={r.hash} /> : "") },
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
							{ key: "side", label: "Side", cell: (o: any) => <span className={cn(o.side === "Buy" ? "text-up" : "text-down")}>{o.side}</span> },
							{ key: "left", label: "Left", num: true, cell: (o: any) => amount(o.amount, { dp: 2, min: 2 }) },
						]}
					/>
				)}
			</Panel>
		</section>
	)
}
