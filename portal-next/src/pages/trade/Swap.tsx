import { Link, useNavigate, useParams } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { ActionButton, Empty, PageHead, Panel, Skeleton, Tabs, Tip, WithTip } from "@/components/silt/ui"
import { amount, price, subnetName } from "@/lib/format"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { effectiveImpact, excludeOwn, guardPrice, impactLevel, ownCrossed, quoteBuy, quoteSell } from "@silt/lib/book.mjs"
import { formatAmount, formatPercent, parseAmount } from "@silt/lib/units.mjs"
import { FEE_TITLE, feeFor, feeText, offerTemplate, orderLeft } from "@silt/ui.mjs"

const TOL = "siltapp.portal.tolerance"
const DEPOSIT = 10_000_000n // every order holds this before matching; it comes back when the order closes
const FEE_FALLBACK = 3_100_000n // until the chain answers
const pct = (x: number) => formatPercent(x).replace("+", "")

export const TradeTabs = ({ netuid, mode }: { netuid: number; mode: "swap" | "advanced" }) => {
	const nav = useNavigate()
	return <Tabs label="Trade mode" value={mode} onChange={(m) => nav(m === "swap" ? { to: "/trade/$netuid", params: { netuid: String(netuid) } } : { to: "/trade/$netuid/advanced", params: { netuid: String(netuid) } })} options={[["swap", "Swap"], ["advanced", "Advanced"]]} />
}

const pickDefault = (ms: any[]) => {
	const traded = [...ms].filter((m) => m.bid || m.ask).sort((a, b) => Number((b.volume24h ?? 0n) - (a.volume24h ?? 0n)) || a.netuid - b.netuid)
	return traded[0]?.netuid ?? ms[0]?.netuid ?? 1
}

export const useBook = (netuid: number) => {
	const { source } = useSilt()
	const [book, setBook] = useState<any | null>(null)
	useEffect(() => {
		setBook(null)
		if (!source?.onBook) return
		return source.onBook(netuid, (b: any) => setBook(b))
	}, [source, netuid])
	return book
}

export const SwapRoute = () => {
	const { netuid } = useParams({ strict: false }) as { netuid?: string }
	const { markets } = useSilt()
	const nav = useNavigate()
	useEffect(() => {
		if (!netuid && markets.length) nav({ to: "/trade/$netuid", params: { netuid: String(pickDefault(markets)) }, replace: true })
	}, [netuid, markets, nav])
	if (!markets.length) return <section className="py-4"><PageHead title="Trade" /><Panel><Skeleton rows={5} /></Panel></section>
	if (!netuid) return null
	const n = Number(netuid)
	if (!markets.some((m: any) => m.netuid === n))
		return <section className="py-4"><PageHead title={"SN" + netuid} sub="There is no subnet with this number yet." /><Link to="/markets" className="underline">All markets</Link></section>
	return <Swap netuid={n} />
}

const Swap = ({ netuid }: { netuid: number }) => {
	const { source, markets, account, wallet, walletState: w } = useSilt()
	const nav = useNavigate()
	const { send, state, clear } = useSendTx()
	const book = useBook(netuid)
	const [side, setSide] = useState<"buy" | "sell">("buy")
	const [edited, setEdited] = useState<"pay" | "get">("pay")
	const [text, setText] = useState("")
	const [tol, setTol] = useState(() => Number(localStorage.getItem(TOL)) || 100)
	const [details, setDetails] = useState(false)
	const [gear, setGear] = useState(false)
	const [confirm, setConfirm] = useState<{ key: string; impact: number } | null>(null)
	const [busy, setBusy] = useState(false)
	const [, tick] = useState(0)
	const market = markets.find((m: any) => m.netuid === netuid) ?? { netuid, ticker: null }
	const unit = subnetName(market)
	const connected = w.status === "connected"
	const ctx = useRef<any>({})
	ctx.current = { source, markets, account, wallet, marketOf: (n: number) => markets.find((m: any) => m.netuid === n) ?? null }

	const mine: any[] | null = !connected ? [] : Array.isArray(account?.offers) ? account.offers.filter((o: any) => o.netuid === netuid) : null
	const g = parseAmount(text)
	let q: any = null
	if (book && g) {
		const own = excludeOwn(book, side, mine ?? [])
		const raw = side === "buy" ? quoteBuy(own, edited === "pay" ? { spend: g } : { receive: g }) : quoteSell(own, edited === "pay" ? { spend: g } : { receive: g })
		const guard = guardPrice(raw, tol, side)
		q = { ...raw, input: g, guard, cancels: ownCrossed(mine ?? [], side, guard) }
	}
	const al = account?.alpha?.find((x: any) => x.netuid === netuid)
	const b = account ? { silt: account.free as bigint, alpha: (al?.free ?? 0n) as bigint } : null
	const payUnit = side === "buy" ? "SILT" : unit
	const getUnit = side === "buy" ? unit : "SILT"
	const payAmount: bigint | null = q ? (edited === "pay" ? q.input : side === "buy" ? q.silt : q.alpha) : null
	const getAmount: bigint | null = q ? (edited === "get" ? q.input : side === "buy" ? q.alpha : q.silt) : null
	const balance = b ? (side === "buy" ? b.silt : b.alpha) : null
	const feeMax = feeFor(ctx.current, offerTemplate(netuid, side), () => tick((x) => x + 1))
	const FEE = feeMax ?? FEE_FALLBACK
	const key = side + ":" + netuid + ":" + String(q?.input ?? "")
	const eff = effectiveImpact(q, market.last)
	const level = impactLevel(eff.impact)
	const confirmed = !!confirm && confirm.key === key && eff.impact !== null && eff.impact <= confirm.impact + 0.0005

	let label: string, reason: string | null = null, action: (() => void) | null = null, disabled = true
	const sideWord = side === "buy" ? "Buy" : "Sell"
	if (!book) reason = "Loading the order book…"
	else if (!(side === "buy" ? book.asks.length : book.bids.length)) reason = side === "buy" ? `No one is selling ${unit} yet` : `No one is buying ${unit} yet`
	else if (!q) reason = "Enter an amount"
	else if (!q.alpha) reason = "Amount too small"
	else if (!connected) { disabled = false; action = () => wallet?.connect() }
	else if (!wallet?.networkMatches()) reason = "Switch Silt Wallet’s network"
	else if (balance !== null && payAmount! > balance) reason = `Not enough ${payUnit}`
	else if (side === "buy" && b && payAmount! + FEE + DEPOSIT > b.silt) reason = "Keep a little SILT for the fee and order deposit"
	else if (side === "sell" && b && b.silt < FEE + DEPOSIT) reason = "Not enough SILT for the fee and order deposit"
	else if (mine === null) reason = "Reading your open orders…"
	else if (!q.complete) reason = `Only ${amount(side === "buy" ? q.alpha : q.silt)} ${getUnit} available under your price limit`
	else if (busy) reason = "Waiting for Silt Wallet…"
	else {
		disabled = false
		action = submit
		if (level === "high" && !confirmed) action = () => setConfirm({ key, impact: eff.impact! })
	}
	if (!connected && q?.alpha && !disabled) label = "Connect Silt Wallet"
	else if (!disabled && level === "high" && !confirmed) label = `Price impact ${pct(eff.impact!)}: review`
	else if (!disabled) label = (level === "high" ? "Confirm: " : "") + `${sideWord} ${amount(q.alpha, { dp: 4, min: 4 })} ${unit}`
	else label = sideWord + " " + unit

	async function submit() {
		if (!q?.guard) return
		const arg: bigint = side === "buy" ? (edited === "pay" ? q.input : q.silt) : edited === "pay" ? q.input : q.alpha
		const what = side === "buy" ? `Buy ${amount(q.alpha)} ${unit} · ${amount(arg)} SILT` : `Sell ${amount(arg)} ${unit} · ≈ ${amount(q.silt)} SILT`
		setBusy(true)
		await send({ pallet: "OrderBook", method: "place_offer", args: { netuid, side: side === "buy" ? "Buy" : "Sell", amount: String(arg), price: q.guard, stake_to: null, from_hotkey: null, on_limit: "Cancel" } }, { what, onInBlock: () => setText("") })
		setBusy(false)
		setConfirm(null)
	}
	const flip = () => { setSide(side === "buy" ? "sell" : "buy"); setEdited(edited === "pay" ? "get" : "pay"); setConfirm(null); clear() }
	const setMax = () => {
		if (!balance) return
		setEdited("pay")
		setText(formatAmount(side === "buy" ? (balance > FEE * 2n + DEPOSIT ? balance - FEE * 2n - DEPOSIT : 0n) : balance, { dp: 9, group: false }))
	}
	const shown = (own: bigint | null, field: "pay" | "get") => (edited === field ? text : own ? formatAmount(own, { dp: 6, group: false }) : "")
	const pairSelect = (
		<select aria-label="Subnet alpha" value={netuid} onChange={(e) => nav({ to: "/trade/$netuid", params: { netuid: e.target.value } })} className="bg-card border-foreground/20 rounded-md border px-2 py-1 text-sm">
			{markets.map((m: any) => <option key={m.netuid} value={m.netuid}>{subnetName(m) + (m.ticker ? " · SN" + m.netuid : "")}</option>)}
		</select>
	)
	const siltChip = <span className="bg-foreground/10 rounded-full px-3 py-1 text-sm font-bold">SILT</span>
	const field = (name: "pay" | "get", title: string, unitSlot: React.ReactNode) => (
		<label className="block">
			<span className="text-foreground/60 text-xs">{title}</span>
			<span className="bg-card border-foreground/20 mt-1 flex items-center gap-2 rounded-lg border px-3 py-2">
				<input inputMode="decimal" autoComplete="off" placeholder="0" aria-label={title} value={shown(name === "pay" ? payAmount : getAmount, name)} onChange={(e) => { setEdited(name); setText(e.target.value); setConfirm(null) }} className="min-w-0 flex-1 bg-transparent text-xl outline-none" />
				{unitSlot}
			</span>
		</label>
	)
	const row = (k: React.ReactNode, v: React.ReactNode) => (
		<div className="border-foreground/5 flex justify-between gap-4 border-b py-1.5 text-sm last:border-0"><dt className="text-foreground/60">{k}</dt><dd className="text-right">{v}</dd></div>
	)
	const impactCls = level === "high" ? "text-down" : level === "medium" ? "text-warn" : ""

	return (
		<section className="py-4">
			<div className="mx-auto max-w-md">
				<div className="mb-3 flex items-center justify-between"><TradeTabs netuid={netuid} mode="swap" /></div>
				<Panel title="Swap" right={<button type="button" aria-label="Price limit" aria-expanded={gear} onClick={() => setGear(!gear)} className="text-foreground/70 hover:text-foreground text-sm underline">Price limit +{tol / 100}%</button>}>
					{gear ? (
						<div className="bg-foreground/5 mb-3 rounded-lg p-3 text-sm">
							<p className="mb-2"><Tip label="Price limit" text="How far past the worst price your swap needs it may fill. Fills what it can up to your price limit. Anything left stays on the book as an open order (with a refundable deposit) until it fills or you cancel it." /></p>
							<div className="flex gap-2">
								{[50, 100, 200, 500].map((v) => (
									<button key={v} type="button" aria-pressed={tol === v} onClick={() => { setTol(v); localStorage.setItem(TOL, String(v)) }} className={cn("rounded-full px-3 py-1 font-bold", tol === v ? "bg-primary text-black" : "bg-foreground/10")}>+{v / 100}%</button>
								))}
							</div>
						</div>
					) : null}
					{field("pay", "You pay", side === "buy" ? siltChip : pairSelect)}
					<p className="text-foreground/60 mt-1 text-right text-xs">{b ? <>Balance {amount(balance, { dp: 4, min: 4 })} {payUnit} · <button type="button" className="text-primary font-bold" onClick={setMax}>Max</button></> : " "}</p>
					<div className="my-1 flex justify-center"><button type="button" aria-label="Swap direction" onClick={flip} className="bg-foreground/10 hover:bg-foreground/20 h-9 w-9 rounded-full text-lg">⇅</button></div>
					{field("get", "You get (estimate)", side === "sell" ? siltChip : pairSelect)}
					{q ? (
						<button type="button" aria-expanded={details} onClick={() => setDetails(!details)} className="text-foreground/70 mt-3 flex w-full items-start justify-between gap-2 text-left text-xs">
							<span>1 {unit} = {q.average ? q.average.toPrecision(5) : "—"} SILT · impact <span className={impactCls}>{pct(eff.impact ?? 0)}</span> · fee {feeText(feeMax).replace("up to ", "≤ ")}</span>
							<span className="shrink-0">{details ? "▴" : "▾"}</span>
						</button>
					) : null}
					{q && details ? (
						<dl className="mt-2">
							{row("Average price", q.average ? q.average.toPrecision(5) + " SILT" : "—")}
							{row("Best price now", price(side === "buy" ? book?.asks[0]?.price : book?.bids[0]?.price) + " SILT")}
							{row(<Tip label="Price impact" text="How much worse your average price is than the best price now, or than the last trade price, whichever is bigger. A bigger swap reaches deeper into the book." />, <span className={impactCls}>{pct(eff.impact ?? 0)}{eff.vsLast !== null && eff.vsLast <= -0.005 ? <span className="text-foreground/60">{` · ${pct(-eff.vsLast)} better than the last trade`}</span> : null}</span>)}
							{row(<Tip label={side === "buy" ? "Highest price you pay" : "Lowest price you accept"} text="Set by your price limit. Every part of the swap fills at this price or better, never worse." />, q.guard ? price(q.guard) + " SILT" : "—")}
							{row(<Tip label="Left on the book" text="Nothing, at today’s book: the swap is sized to fill within your price limit. If the book moves before it is included, any part that can’t fill at your limit stays on the book as an open order (with a refundable deposit) until it fills or you cancel it." />, "nothing now")}
							{side === "buy" ? row(<Tip label="Goes to" text="If you’ve chosen an auto-stake validator in Silt Wallet, the alpha you buy is staked to it and earns from day one; otherwise it stays free in your account." />, "your account") : null}
							{row(<WithTip text={FEE_TITLE}><span>Network fee</span></WithTip>, feeText(feeMax))}
						</dl>
					) : null}
					{q?.cancels?.length ? (
						<p className="text-warn mt-3 text-sm">
							You have your own open {q.cancels.length === 1 ? "order" : "orders"} at this price: {q.cancels.map((o: any) => orderLeft(ctx.current, o)).join("; ")}. Silt never trades you against yourself, so {q.cancels.length === 1 ? "it will be cancelled and refunded" : "they will be cancelled and refunded"} when this swap runs.
						</p>
					) : null}
					<ActionButton className="mt-4 w-full" disabled={disabled} onClick={() => action?.()}>{label}</ActionButton>
					{reason ? <p className="text-foreground/60 mt-1 text-center text-xs">{reason}</p> : null}
					<TxResult state={state} />
					{state.kind === "ok" ? <p className="mt-2 text-xs"><Link to="/trade/$netuid/advanced" params={{ netuid: String(netuid) }} className="underline">See your open orders in Advanced</Link></p> : null}
				</Panel>
				<details className="text-foreground/70 mt-3 text-sm">
					<summary className="cursor-pointer">Learn how swaps work</summary>
					<p className="mt-2">A swap is one order on Silt’s order book that fills right away: it takes the cheapest offers up to your price limit. If the book moves before your swap is included and part can’t fill within the price limit, the rest stays on the book as an open order (with a refundable deposit). For limit orders and the full book, use <Link to="/trade/$netuid/advanced" params={{ netuid: String(netuid) }} className="underline">Advanced</Link>.</p>
				</details>
			</div>
		</section>
	)
}
