import { Link, notFound, useNavigate, useParams } from "@tanstack/react-router"
import { Change } from "@/components/silt/Spark"
import { useEffect, useRef, useState } from "react"
import { MarketChart } from "@/components/silt/MarketChart"
import { ActionButton, Empty, PageHead, Panel, Skeleton, Tabs, Tip, WithTip } from "@/components/silt/ui"
import { amount, amount4, compact, price, round4, subnetName } from "@/lib/format"
import { AtMyPrice } from "@/pages/trade/AtMyPrice"
import { ValidatorYields } from "@/pages/trade/ValidatorYields"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { effectiveImpact, excludeOwn, guardPrice, impactLevel, ownCrossed, quoteBuy, quoteSell } from "@silt/lib/book.mjs"
import { formatAmount, formatPercent, parseAmount } from "@silt/lib/units.mjs"
import { FEE_TITLE, feeFor, feeText, offerTemplate, orderLeft } from "@silt/ui.mjs"

const TOL = "siltapp.portal.tolerance"
const DEPOSIT = 10_000_000n // every order holds this before matching; it comes back when the order closes
const FEE_FALLBACK = 3_100_000n // until the chain answers
const a4 = amount4
export const Chevron = ({ up }: { up?: boolean }) => (
	<svg aria-hidden width="16" height="16" viewBox="0 0 16 16" className="inline-block align-middle"><path d={up ? "M3 10l5-5 5 5" : "M3 6l5 5 5-5"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
const pct = (x: number) => formatPercent(x).replace("+", "")

export const TradeTabs = ({ netuid, mode }: { netuid: number; mode: "swap" | "advanced" }) => {
	const nav = useNavigate()
	return <Tabs label="Trade mode" value={mode} onChange={(m) => nav(m === "swap" ? { to: "/trade/$netuid", params: { netuid: String(netuid) } } : { to: "/trade/$netuid/advanced", params: { netuid: String(netuid) } })} options={[["swap", "Swap"], ["advanced", "Advanced"]]} />
}

export const pickDefault = (ms: any[]) => {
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
	if (!/^\d+$/.test(netuid)) throw notFound() // #/trade/advanced is not a subnet
	const n = Number(netuid)
	if (!markets.some((m: any) => m.netuid === n))
		return <section className="py-4"><PageHead title={"SN" + netuid} sub="There is no subnet with this number yet." /><Link to="/trade" className="underline">All markets</Link></section>
	return <Swap netuid={n} />
}

/** The bar above both trade views: the pair, its price and 24 h change, and the Swap / Advanced switch, which sits in the same place on both. */
export const TradeBar = ({ netuid, mode, children, fmt = price }: { netuid: number; mode: "swap" | "advanced"; children?: React.ReactNode; fmt?: (p: any) => string }) => {
	const { markets } = useSilt()
	const nav = useNavigate()
	const market = markets.find((m: any) => m.netuid === netuid) ?? { netuid }
	const base = mode === "swap" ? "/trade/$netuid" : "/trade/$netuid/advanced"
	return (
		<div className="bg-card border-foreground/10 mb-4 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-lg border p-4">
			{/* One row from 1024 px up; below that the pair and the switch share the first row and the figures sit under them. The switch is in the same place on both views. */}
			<div className="order-1"><TokenPick netuid={netuid} markets={markets} onPick={(n) => nav({ to: base, params: { netuid: String(n) } })} /></div>
			<div className="order-2 ml-auto min-[1024px]:order-3"><TradeTabs netuid={netuid} mode={mode} /></div>
			<div className="order-3 flex basis-full flex-wrap items-end gap-x-8 gap-y-2 min-[1024px]:order-2 min-[1024px]:basis-auto">
				<div className="text-[2.4rem] font-bold leading-none tabular-nums">{market.last ? fmt(market.last) : "—"} <span className="text-foreground/60 text-[1.4rem] font-normal">SILT</span></div>
				<div><div className="text-foreground/60 text-[1.3rem]">24 h</div><div className="text-[1.8rem] font-bold"><Change x={market.change24h} /></div></div>
				{children}
			</div>
		</div>
	)
}

const Swap = ({ netuid }: { netuid: number }) => {
	const { markets } = useSilt()
	const market = markets.find((m: any) => m.netuid === netuid) ?? { netuid }
	const unit = subnetName(market)
	return (
		<section className="py-4">
			<TradeBar netuid={netuid} mode="swap">
				<div><div className="text-foreground/60 text-[1.3rem]">24 h volume</div><div className="text-[1.8rem] font-bold tabular-nums">{market.volume24h == null ? "—" : compact(market.volume24h) + " SILT"}</div></div>
			</TradeBar>
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,46rem)_minmax(0,1fr)]">
				<SwapBox netuid={netuid} />
				<Panel title={`${unit} price`} className="min-w-0">
					<MarketChart netuid={netuid} last={market.last} height={260} />
					<p className="mt-3 text-[1.4rem]"><Link to="/subnets/$netuid" params={{ netuid: String(netuid) }} className="text-link underline underline-offset-4">Subnet details ↗</Link></p>
				</Panel>
			</div>
			<ValidatorYields netuid={netuid} unit={unit} />
		</section>
	)
}

export const TokenPick = ({ netuid, markets, onPick }: { netuid: number; markets: any[]; onPick: (n: number) => void }) => {
	const [open, setOpen] = useState(false)
	const [q, setQ] = useState("")
	const box = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!open) return
		const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
		document.addEventListener("mousedown", away); document.addEventListener("keydown", esc)
		return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc) }
	}, [open])
	const cur = markets.find((m: any) => m.netuid === netuid)
	const t = q.trim().toLowerCase().replace(/^sn\s*/, "")
	const list = markets.filter((m: any) => !t || String(m.netuid) === t || [m.ticker, m.name].some((x) => x && String(x).toLowerCase().includes(t)))
	return (
		<div ref={box} className="relative">
			<button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} className="bg-foreground/10 hover:bg-foreground/20 rounded-full px-3 py-1.5 text-[1.6rem] font-bold whitespace-nowrap">
				{subnetName(cur ?? { netuid })} <Chevron />
			</button>
			{open ? (
				<div className="bg-card border-foreground/20 absolute right-0 z-20 mt-2 w-[30rem] max-w-[calc(100vw-3rem)] rounded-xl border p-2 shadow-xl">
					<input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subnets" aria-label="Search subnets" className="bg-background border-control mb-2 w-full rounded-lg border px-3 py-2 text-[1.5rem] outline-none" />
					<ul role="listbox" className="max-h-80 overflow-y-auto">
						{list.map((m: any) => (
							<li key={m.netuid}>
								<button type="button" role="option" aria-selected={m.netuid === netuid} onClick={() => { setOpen(false); setQ(""); onPick(m.netuid) }} className={cn("hover:bg-foreground/10 flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[1.5rem]", m.netuid === netuid && "bg-foreground/10")}>
									<span><b>{subnetName(m)}</b> {m.ticker ? <span className="text-foreground/60 text-[1.3rem]">SN{m.netuid}</span> : null}</span>
									<span className="flex items-center gap-3 tabular-nums"><span>{m.last ? price(m.last) : "—"}</span><span className="w-20 text-right"><Change x={m.change24h} /></span></span>
								</button>
							</li>
						))}
						{!list.length ? <li className="text-foreground/60 px-3 py-2 text-[1.4rem]">No subnet matches.</li> : null}
					</ul>
				</div>
			) : null}
		</div>
	)
}

/** The swap card itself: used on the Trade page and on each market's page. `embedded` keeps you on the market page when you pick another pair. */
export const SwapBox = ({ netuid, embedded }: { netuid: number; embedded?: boolean }) => {
	const { source, markets, account, wallet, walletState: w } = useSilt()
	const nav = useNavigate()
	const { send, state, clear } = useSendTx()
	const book = useBook(netuid)
	const [side, setSide] = useState<"buy" | "sell">("buy")
	const [edited, setEdited] = useState<"pay" | "get">("pay")
	const [text, setText] = useState("")
	const [tol, setTol] = useState(() => Number(localStorage.getItem(TOL)) || 500)
	const [details, setDetails] = useState(false)
	const [mode, setMode] = useState<"now" | "limit">("now") // "Now, best price" or "At my price" (the same two tabs as Silt Wallet)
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
	else if (!q.complete) reason = `Only ${a4(side === "buy" ? q.alpha : q.silt)} ${getUnit} can be filled within your max price. The book is thin, and a swap that can’t fully fill isn’t sent.`
	else if (!connected) { disabled = false; action = () => wallet?.connect() }
	else if (!wallet?.networkMatches()) reason = "Switch Silt Wallet’s network"
	else if (balance !== null && payAmount! > balance) reason = `Not enough ${payUnit}`
	else if (side === "buy" && b && payAmount! + FEE + DEPOSIT > b.silt) reason = "Keep a little SILT for the fee and order deposit"
	else if (side === "sell" && b && b.silt < FEE + DEPOSIT) reason = "Not enough SILT for the fee and order deposit"
	else if (mine === null) reason = "Reading your open orders…"
	else if (busy) reason = null
	else {
		disabled = false
		action = submit
		if (level === "high" && !confirmed) action = () => setConfirm({ key, impact: eff.impact! })
	}
	const over = !!reason && /^Not enough|^Keep a little|^Only /.test(reason)
	if (!connected && q?.alpha && !disabled) label = "Connect Silt Wallet"
	else if (!disabled && level === "high" && !confirmed) label = `Price impact ${pct(eff.impact!)}: review`
	else if (!disabled) label = (level === "high" ? "Confirm: " : "") + `${sideWord} ${a4(q.alpha)} ${unit}`
	else label = sideWord + " " + unit

	async function submit() {
		if (!q?.guard) return
		const arg: bigint = side === "buy" ? (edited === "pay" ? q.input : q.silt) : edited === "pay" ? q.input : q.alpha
		const what = side === "buy" ? `Buy ${a4(q.alpha)} ${unit} · ${a4(arg)} SILT` : `Sell ${a4(arg)} ${unit} · ≈ ${a4(q.silt)} SILT`
		setBusy(true)
		await send({ pallet: "OrderBook", method: "place_offer", args: { netuid, side: side === "buy" ? "Buy" : "Sell", amount: String(arg), price: q.guard, stake_to: null, from_hotkey: null, on_limit: "Cancel" } }, { what, requested: arg, onInBlock: () => setText("") })
		setBusy(false)
		setConfirm(null)
	}
	const flip = () => { setSide(side === "buy" ? "sell" : "buy"); setEdited(edited === "pay" ? "get" : "pay"); setConfirm(null); clear() }
	const setMax = () => {
		if (!balance) return
		setEdited("pay")
		setText(formatAmount(side === "buy" ? (balance > FEE * 2n + DEPOSIT ? balance - FEE * 2n - DEPOSIT : 0n) : balance, { dp: 9, group: false }))
	}
	const shown = (own: bigint | null, field: "pay" | "get") => (edited === field ? text : own ? formatAmount(round4(own), { dp: 4, min: 4, group: false }) : "")
	const pairSelect = <TokenPick netuid={netuid} markets={markets} onPick={(n) => nav(embedded ? { to: "/subnets/$netuid", params: { netuid: String(n) } } : { to: "/trade/$netuid", params: { netuid: String(n) } })} />
	const siltChip = <span className="bg-foreground/10 rounded-full px-3 py-1.5 text-[1.6rem] font-bold">SILT</span>
	const field = (name: "pay" | "get", title: string, unitSlot: React.ReactNode) => (
		<label className="block">
			<span className="text-foreground/60 text-[1.4rem]">{title}</span>
			<span data-field className={cn("bg-card mt-1 flex items-center gap-2 rounded-xl border px-4 py-3", over && name === "pay" ? "border-down" : "border-control")}>
				<input inputMode="decimal" autoComplete="off" placeholder="0" aria-label={title} value={shown(name === "pay" ? payAmount : getAmount, name)} onChange={(e) => { setEdited(name); setText(e.target.value); setConfirm(null) }} className="min-w-0 flex-1 bg-transparent text-[3.8rem] leading-tight outline-none" />
				{unitSlot}
			</span>
		</label>
	)
	const row = (k: React.ReactNode, v: React.ReactNode) => (
		<div className="border-foreground/5 flex justify-between gap-4 border-b py-2 last:border-0"><dt className="text-foreground/60">{k}</dt><dd className="text-right">{v}</dd></div>
	)
	const impactCls = level === "high" ? "text-down" : level === "medium" ? "text-warn" : ""

	const partial = !!q && !q.complete
	const bestPrice = price(side === "buy" ? book?.asks[0]?.price : book?.bids[0]?.price)
	return (
		<div className="w-full">
				<div className="mb-3"><Tabs label="When to trade" value={mode} onChange={(v) => { setMode(v as "now" | "limit"); clear() }} options={[["now", "Now, best price"], ["limit", "At my price"]]} /></div>
				{mode === "limit" ? (
					<div className="bg-card border-foreground/10 rounded-xl border p-4 text-[1.6rem] sm:p-5"><AtMyPrice netuid={netuid} unit={unit} book={book} market={market} /></div>
				) : (
				<div className="bg-card border-foreground/10 rounded-xl border p-4 text-[1.6rem] sm:p-5">
					<div className="mb-3 flex items-center justify-between gap-3">
						<p className="text-foreground/80">{side === "buy" ? `Buying ${unit} with SILT` : `Selling ${unit} for SILT`}</p>
						<WithTip text="The most you will pay beyond the last offer your swap needs to reach (or the least you accept below it), measured from that offer, not from the best price. If the price moves further than this before your swap runs, that part does not fill. Anything not filled stays on the book as an open order you can cancel." focusable>
							<button type="button" aria-label="Max price setting" aria-expanded={gear} onClick={() => setGear(!gear)} className="border-foreground/30 hover:border-foreground/60 flex min-h-[4rem] items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[1.5rem] font-bold"><span aria-hidden className="text-[1.8rem] leading-none">⚙</span> {side === "buy" ? "Max price" : "Min price"} {side === "buy" ? "+" : "−"}{tol / 100}%</button>
						</WithTip>
					</div>
					{gear ? (
						<div className="bg-foreground/5 mb-3 rounded-lg p-3 text-[1.4rem]">
							<p className="mb-2"><Tip label="Price limit" text="How far past the last offer your swap needs it may fill (measured from that offer, not from the best price). Fills what it can up to your price limit. Anything left stays on the book as an open order (with a refundable deposit) until it fills or you cancel it." /></p>
							<div className="flex gap-2">
								{[50, 100, 200, 500].map((v) => (
									<button key={v} type="button" aria-pressed={tol === v} onClick={() => { setTol(v); localStorage.setItem(TOL, String(v)) }} className={cn("rounded-full px-4 py-1.5 font-bold", tol === v ? "bg-primary text-primary-foreground" : "bg-foreground/10")}>{side === "buy" ? "+" : "−"}{v / 100}%</button>
								))}
							</div>
						</div>
					) : null}
					{field("pay", "You pay", side === "buy" ? siltChip : pairSelect)}
					<div className="mt-2 flex items-center justify-end gap-2 text-[1.4rem]">
						{b ? (
							<>
								<span className="text-foreground/70">Balance {a4(balance)} {payUnit}</span>
								<button type="button" onClick={setMax} className="bg-foreground/10 hover:bg-foreground/20 text-link rounded-full px-3 py-0.5 font-bold">Max</button>
							</>
						) : null}
					</div>
					<div className="my-1 flex justify-center"><button type="button" aria-label="Swap direction" onClick={flip} className="bg-foreground/10 hover:bg-foreground/20 h-11 w-11 rounded-full text-xl">⇅</button></div>
					{field("get", "You get (estimate)", side === "sell" ? siltChip : pairSelect)}
					{q ? (
						<>
							<button type="button" aria-expanded={details} onClick={() => setDetails(!details)} className="mt-3 flex w-full items-center justify-between gap-2 text-left text-[1.4rem]">
								<span className="text-foreground/80 underline decoration-dotted underline-offset-4">Details <Chevron up={details} /></span>
								<span className="text-foreground/70">impact <span className={impactCls}>{pct(eff.impact ?? 0)}</span></span>
							</button>
							{!details ? <p className="text-foreground/60 mt-1 text-[1.4rem]">1 {unit} = {q.average ? q.average.toPrecision(5) : "—"} SILT · fee {feeText(feeMax).replace("up to ", "≤ ")}</p> : null}
						</>
					) : null}
					{q && details ? (
						<dl className="mt-2 text-[1.5rem]">
							{row("Average price", q.average ? q.average.toPrecision(5) + " SILT" : "—")}
							{row("Best price now", bestPrice + " SILT")}
							{row(<Tip label="Price impact" text="How much worse your average price is than the best price now, or than the last trade price, whichever is bigger. A bigger swap reaches deeper into the book." />, <span className={impactCls}>{pct(eff.impact ?? 0)}{eff.vsLast !== null && eff.vsLast <= -0.005 ? <span className="text-foreground/60">{` · ${pct(-eff.vsLast)} better than the last trade`}</span> : null}</span>)}
							{row(<Tip label={side === "buy" ? "Highest price you pay" : "Lowest price you accept"} text="Set by your price limit. Every part of the swap fills at this price or better, never worse." />, q.guard ? price(q.guard) + " SILT" : "—")}
							{row(<Tip label="Left on the book" text="Nothing, at today’s book: the swap is sized to fill within your price limit. If the book moves before it is included, any part that can’t fill at your limit stays on the book as an open order (with a refundable deposit) until it fills or you cancel it." />, partial ? "Only part can be filled" : "nothing now")}
							{side === "buy" ? row(<Tip label="Goes to" text="If you’ve chosen an auto-stake validator in Silt Wallet, the subnet tokens you buy are staked to it and earns from day one; otherwise it stays free in your account." />, "your account") : null}
							{row(<WithTip text={FEE_TITLE}><span>Network fee</span></WithTip>, feeText(feeMax))}
						</dl>
					) : null}
					{q?.cancels?.length ? (
						<p className="text-warn mt-3 text-[1.4rem]">
							<WithTip text={`Your open ${q.cancels.length === 1 ? "order" : "orders"} at this price: ${q.cancels.map((o: any) => orderLeft(ctx.current, o)).join("; ")}. Silt never trades you against yourself, so ${q.cancels.length === 1 ? "it is cancelled and refunded" : "they are cancelled and refunded"} when this swap runs.`} focusable>
								<span className="underline decoration-dotted underline-offset-4">This swap cancels {q.cancels.length === 1 ? "one of your open orders" : `${q.cancels.length} of your open orders`}</span>
							</WithTip>{" "}and refunds it.
						</p>
					) : null}
					{q?.complete && level !== "low" && eff.impact !== null ? (
						<p className={cn("mt-3 rounded-lg border px-3 py-2 text-[1.4rem]", level === "high" ? "border-down/40 bg-down/10 text-down" : "border-warn/40 bg-warn/10 text-warn")}>
							{level === "high" ? "High price impact" : "Price impact"}: you {side === "buy" ? "pay" : "get"} about {pct(eff.impact)} {side === "buy" ? "above" : "below"} the best price.{level === "high" ? " You will be asked to confirm." : ""}
						</p>
					) : null}
					<ActionButton className="mt-4 w-full !py-3.5 !text-[1.7rem]" disabled={disabled} onClick={() => action?.()}>{label}</ActionButton>
					{reason ? <p className={cn("mt-2 text-center text-[1.4rem]", over ? "text-down" : "text-foreground/70")}>{reason}</p> : null}
					{partial && q?.alpha ? (
						<p className="mt-2 text-center"><button type="button" className="bg-foreground/10 hover:bg-foreground/20 rounded-full px-4 py-1.5 text-[1.4rem] font-bold" onClick={() => { setEdited(side === "buy" ? "get" : "pay"); setText(formatAmount(q.alpha, { dp: 4, group: false })); setConfirm(null) }}>{sideWord} {formatAmount(q.alpha, { dp: 4, min: 4 })} {unit} instead</button></p>
					) : null}
					<TxResult state={state} />
					{state.kind === "ok" ? <p className="mt-2 text-[1.4rem]"><Link to="/trade/$netuid/advanced" params={{ netuid: String(netuid) }} className="underline">See your open orders in Advanced</Link></p> : null}
				</div>
				)}
				<details className="text-foreground/70 mt-3 px-1 text-[1.4rem]">
					<summary className="cursor-pointer">Learn how swaps work</summary>
					<p className="mt-2">A swap is one order on Silt’s order book that fills right away: it takes the cheapest offers up to your price limit. If the book moves before your swap is included and part can’t fill within the price limit, the rest stays on the book as an open order (with a refundable deposit). For limit orders and the full book, use <Link to="/trade/$netuid/advanced" params={{ netuid: String(netuid) }} className="underline">Advanced</Link>.</p>
				</details>
		</div>
	)
}
