import { Link } from "@tanstack/react-router"
import { useMemo } from "react"
import { ActionButton, Amt, Avatar, AddressLine, BlockLink, DailyYield, DataTable, Empty, ErrorBox, PageHead, Panel, Stat, TxLink, When, WithTip } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, amount4, price, shortAddress, siltFor, subnetName } from "@/lib/format"
import { useState } from "react"
import { validatorName } from "@/pages/validators/Validators"
import { useSilt } from "@/silt/SiltProvider"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { Button } from "@/ui/atoms/Button"
import { cn } from "@/util/cn"
import { firstRewardNote, stakeStatus } from "@/lib/rounds"
import { alphaReturn, HOLDING_TIP, siltReturn, type HoldingReturn } from "@/lib/holdingReturns"
import { HistoryFrom } from "@/components/silt/HistoryFrom"
import { RewardsChoice } from "@/components/silt/RewardsChoice"
import { MyHotkeys } from "@/pages/portfolio/Hotkeys"
import { SendStaked } from "@/pages/portfolio/SendStaked"
import { useValidatorYields } from "@/pages/trade/ValidatorYields"

type Row = { netuid: number; unit: string; glyph: string; free: bigint; staked: bigint; inOrders: bigint; value: bigint | null; price: any }

/** "≈ 0.13% a day · ≈ 1.2345 SILT a day" under a staked amount, with the tip that it is today's rate and no promise. */
const HoldingLine = ({ r, unit }: { r: HoldingReturn | undefined; unit: string }) =>
	r ? (
		<WithTip text={HOLDING_TIP}>
			<span data-holding-return className="text-foreground/60 block cursor-help whitespace-nowrap text-xs">
				<DailyYield yearly={r.pct * 365} suffix=" a day" /> · ≈ {amount(r.perDay, { dp: r.perDay < 1_000_000_000n ? 4 : 2, min: 2 })} {unit} a day
			</span>
		</WithTip>
	) : null

// The connected account: what it holds, what that is worth, its open orders, its staking and its history.
export const PortfolioPage = () => {
	const { source, markets, walletState: w, account: acct, wallet, head } = useSilt()
	const address = w.status === "connected" ? w.address : undefined
	const { send, state: txState } = useSendTx()
	const [cancelling, setCancelling] = useState<Set<string>>(new Set())
	const staking = useRead<any>(source?.staking ? () => source.staking() : null, [source], { every: 30_000 })
	const cancel = async (o: any) => {
		const id = String(o.id)
		if (cancelling.has(id)) return
		setCancelling((s) => new Set(s).add(id))
		const unit = subnetName(markets.find((m: any) => m.netuid === o.netuid) ?? { netuid: o.netuid })
		await send({ pallet: "OrderBook", method: "cancel_offer", args: { offer_id: id } }, { what: `Cancel ${o.side.toLowerCase()} order, ${unit}, ${amount(o.amount, { dp: 2 })} left` })
		setCancelling((s) => { const n = new Set(s); n.delete(id); return n })
	}
	const [sending, setSending] = useState<number | null>(null)
	const yields = useValidatorYields()
	/** What each staked holding earns a day (the wallet's maths): SILT behind the validators you chose, a subnet token at its validator's last-payout yield. */
	const returns = useMemo(() => {
		const out = new Map<number, HoldingReturn>()
		if (!acct || acct.stakeUnread) return out
		const sd = staking.data
		if (sd?.validators && acct.staking.bonded > 0n) { const r = siltReturn(sd, acct.staking.bonded, acct.staking.nominations ?? []); if (r) out.set(0, r) }
		for (const x of acct.alpha) { const r = x.staked > 0n ? alphaReturn(x.stakes ?? [], yields.data?.get(x.netuid)) : null; if (r) out.set(x.netuid, r) }
		return out
	}, [acct, staking.data, yields.data])
	const vName = (stash: string) => validatorName(staking.data?.validators?.find((v: any) => v.stash === stash) ?? { stash })
	const act = useRead<any[]>(address && source?.activity ? () => source.activity(address) : null, [source, address])
	const marketOf = (n: number) => markets.find((m: any) => m.netuid === n) ?? null

	const calc = useMemo(() => {
		if (!acct) return null
		const inOrdersSilt = acct.offers.filter((o: any) => o.side === "Buy").reduce((s: bigint, o: any) => s + o.amount, 0n)
		const cut = (v: bigint) => v - (v % 10_000_000n) // shown to 2 decimals, so the total is the sum of what is shown
		const silt: Row = { netuid: 0, unit: "SILT", glyph: "S", free: acct.free, staked: acct.staking.bonded, inOrders: inOrdersSilt, value: cut(acct.free + acct.staking.bonded + inOrdersSilt), price: null }
		let alphaValue = 0n
		const rows: Row[] = [silt]
		for (const x of acct.alpha) {
			const m = marketOf(x.netuid) ?? { netuid: x.netuid }
			const total = x.free + x.staked + (x.inOrders ?? 0n)
			const value = m.last ? cut(siltFor(total, m.last)) : null
			if (value) alphaValue += value
			rows.push({ netuid: x.netuid, unit: subnetName(m), glyph: m.glyph || "·", free: x.free, staked: x.staked, inOrders: x.inOrders ?? 0n, value, price: m.last })
		}
		return { rows, alphaValue, total: silt.value! + alphaValue }
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [acct, markets])

	if (!address)
		return (
			<section className="py-4">
				<PageHead title="Portfolio" />
				<Panel>
					<Empty>
						<p>Connect Silt Wallet to see your balances, orders and stake.</p>
						<p className="text-foreground/60 mt-2 text-sm">To look at any other address without a wallet, open it from the Explorer search box.</p>
						<div className="mt-4 flex justify-center"><Button disabled={!source || w.status === "connecting"} onClick={() => wallet?.connect()}>{w.status === "connecting" ? "Connecting…" : "Connect"}</Button></div>
					</Empty>
				</Panel>
			</section>
		)
	if (!acct) return <p className="text-foreground/60 py-8">Loading balances…</p>
	const c = calc!
	const s = acct.staking
	const sd = staking.data
	const earning = s.bonded > 0n && sd?.era ? stakeStatus({ era: sd.era, now: Date.now(), nominatedIn: s.nominatedIn ?? null, hasChoice: s.nominations.length > 0, anyActive: s.nominations.some((x: string) => sd.validators?.find((v: any) => v.stash === x)?.active) }) : null
	const firstReward = sd?.era ? firstRewardNote({ era: sd.era, now: Date.now(), nominatedIn: s.nominatedIn ?? null, staked: s.bonded > 0n, hasRewards: Array.isArray(s.rewards) ? s.rewards.length > 0 : null }) : null
	return (
		<section className="py-4">
			<PageHead title="Portfolio" sub={<AddressLine address={address} />} right={<Link to="/account/$address" params={{ address }} className="text-foreground/60 text-sm hover:underline">Public view →</Link>} />
			{acct.stakeUnread ? <div className="mb-4"><ErrorBox>Your staked subnet tokens couldn’t be read just now, so stakes and the total value are incomplete. Nothing has been unstaked; reload to try again.</ErrorBox></div> : null}
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-1">
				<Stat label="Total value" tip="Free + Staked + SILT in open orders + Subnet token value." value={<Amt g={c.total} unit="SILT" />} />
				<Stat label="Free SILT" value={<Amt g={acct.free} unit="SILT" />} />
				<Stat label="Staked SILT" value={<Amt g={s.bonded} unit="SILT" />} />
				<Stat label="SILT in open orders" tip="SILT set aside for your open buy orders. It comes back when an order fills or is cancelled." value={<Amt g={c.rows[0]!.inOrders} unit="SILT" />} />
				<Stat label="Subnet token value" value={<Amt g={c.alphaValue} unit="SILT" />} />
			</dl>
			<Panel title="Balances">
				<DataTable
					rows={c.rows}
					rowKey={(r) => String(r.netuid)}
					empty="Nothing held yet."
					columns={[
						{ key: "asset", label: "Asset", cell: (r) => <span className="flex items-center gap-2"><Avatar glyph={r.glyph} name={r.unit} netuid={r.netuid} size={3} /><b>{r.unit}</b>{r.netuid ? <span className="text-foreground/60 text-xs">SN{r.netuid}</span> : null}</span> },
						{ key: "free", label: "Free", num: true, cell: (r) => amount(r.free, { dp: 2, min: 2 }) },
						{ key: "staked", label: "Staked", num: true, cell: (r) => (r.netuid !== 0 && acct.stakeUnread ? <WithTip text="Your staked subnet tokens could not be read just now. It has not gone anywhere; reload to try again."><span className="text-down">couldn’t be read</span></WithTip> : <>{amount(r.staked, { dp: 2, min: 2 })}<HoldingLine r={returns.get(r.netuid)} unit={r.unit} />{r.netuid !== 0 && r.staked > 0n && acct.alpha.find((x: any) => x.netuid === r.netuid)?.stakes?.length ? <button type="button" onClick={() => setSending(r.netuid)} className="text-link mt-0.5 block text-xs font-bold underline">Send staked</button> : null}</>) },
						{ key: "ord", label: "In open orders", num: true, hideOnPhone: true, cell: (r) => amount(r.inOrders, { dp: 2, min: 2 }) },
						{ key: "price", label: "Price (SILT)", num: true, hideOnPhone: true, cell: (r) => (r.netuid ? price(r.price) : "1") },
						{ key: "value", label: "Value (SILT)", num: true, cell: (r) => (r.value === null ? <span className="text-foreground/60">no price</span> : amount(r.value, { dp: 2 })) },
					]}
				/>
				{acct.free < 50_000_000n ? <p className="mt-3 text-warn">Keep a little SILT for fees: fees are paid in SILT only.</p> : null}
				<p className="text-foreground/60 mt-3 text-sm">Values use each pair’s last traded price. A subnet token that has never traded shows “no price” and adds nothing to the total. Staking and unstaking are on the Stake page. Cancelling an order refunds its escrow and 0.01 SILT deposit.</p>
			</Panel>
			{sending !== null ? (() => { const x = acct.alpha.find((a: any) => a.netuid === sending); const row = c.rows.find((r) => r.netuid === sending); return x && row ? <SendStaked netuid={sending} unit={row.unit} stakes={x.stakes.filter((t: any) => t.amount > 0n)} vName={vName} onClose={() => setSending(null)} /> : null })() : null}
			{s.bonded > 0n ? <RewardsChoice bonded={s.bonded} payee={s.payee} /> : null}
			<MyHotkeys address={address} />
			<div className="mt-4 grid gap-4 lg:grid-cols-2">
				<Panel title={`Open orders (${acct.offers.length})`}>
					<DataTable rows={acct.offers} rowKey={(o: any) => String(o.id)} empty="No open orders." columns={[
						{ key: "pair", label: "Pair", cell: (o: any) => subnetName(marketOf(o.netuid) ?? { netuid: o.netuid }) },
						{ key: "side", label: "Side", cell: (o: any) => <span className={cn(o.side === "Buy" ? "text-up" : "text-down")}>{o.side}</span> },
						{ key: "price", label: "Price", num: true, cell: (o: any) => price(o.price) },
						{ key: "left", label: "Left", num: true, cell: (o: any) => amount(o.amount, { dp: 4 }) },
						{ key: "x", label: "", cell: (o: any) => <ActionButton small variant="outline" disabled={cancelling.has(String(o.id))} onClick={() => cancel(o)}>{cancelling.has(String(o.id)) ? "Cancelling…" : "Cancel"}</ActionButton> },
					]} />
					<TxResult state={txState} />
				</Panel>
				<Panel title="Staking" right={<Link to="/stake" className="text-sm underline">Manage stake →</Link>}>
					<dl>
						<div className="border-foreground/5 flex justify-between gap-4 border-b py-2 text-sm"><dt className="text-foreground/60">Staked</dt><dd>{amount(s.bonded, { dp: 2, min: 2 })} SILT</dd></div>
						<div className="border-foreground/5 flex justify-between gap-4 border-b py-2 text-sm"><dt className="text-foreground/60">Nominating</dt><dd className="text-right">{s.nominations.length ? s.nominations.map((x: string, i: number) => <span key={x}>{i ? ", " : ""}<Link to="/validator/$stash" params={{ stash: x }} className="whitespace-nowrap underline decoration-foreground/30 underline-offset-2"><WithTip text={x}><span>{vName(x)}</span></WithTip></Link></span>) : "nobody"}</dd></div>
						{earning ? <div className="border-foreground/5 flex justify-between gap-4 border-b py-2 text-sm"><dt className="text-foreground/60">Status</dt><dd className="text-right">{earning}</dd></div> : null}
						{firstReward ? <p className="text-foreground/70 border-foreground/5 border-b py-2 text-sm" data-first-reward>{firstReward}</p> : null}
						<div className="flex justify-between gap-4 py-2 text-sm"><dt className="text-foreground/60">Last daily reward</dt><dd>{s.rewards?.length ? <span className="text-up">+{amount(s.rewards[0].reward)} SILT</span> : "—"}</dd></div>
					</dl>
				</Panel>
			</div>
			<Panel className="mt-4" title="History" right={<Link to="/activity" className="text-sm underline">All activity</Link>}>
				<HistoryFrom className="text-foreground/60 mb-2 text-sm" />
				{act.loading ? <Empty>Loading history…</Empty> : act.data === null ? <Empty>{source?.indexer ? "Couldn’t load history." : "History appears when the indexer is running."}</Empty> : (
					<DataTable rows={act.data} rowKey={(r: any, i) => r.hash ?? String(i)} empty="No transactions yet." columns={[
						{ key: "k", label: "What", cell: (r: any) => <b>{r.kind}</b> },
						{ key: "s", label: "Details", cell: (r: any) => <span className="text-foreground/70">{r.summary}</span> },
						{ key: "b", label: "Block", num: true, hideOnPhone: true, cell: (r: any) => (r.block ? <BlockLink n={r.block} /> : "—") },
						{ key: "a", label: "Age", hideOnPhone: true, cell: (r: any) => <When ms={r.time ?? (r.block && head?.best ? Date.now() - (head.best - r.block) * (source?.blockMs ?? 3000) : null)} /> },
						{ key: "h", label: "", cell: (r: any) => (r.hash ? <TxLink hash={r.hash} /> : "") },
					]} />
				)}
			</Panel>
		</section>
	)
}
