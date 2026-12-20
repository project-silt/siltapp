import { shownHeight, useHeightOffset } from "@/lib/heights"
import { Link, notFound, useNavigate, useParams } from "@tanstack/react-router"
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Change } from "@/components/silt/Spark"
import { ActionButton, Ago, DataTable, Empty, OptionPill, PageHead, Panel, Skeleton, Tabs, Tip, WithTip } from "@/components/silt/ui"
import { amount, amount4, compact, price, subnetName } from "@/lib/format"
import { colorNow, cv } from "@/palette"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { effectiveImpact, excludeOwn, groupingSteps, groupLevels, guardPrice, impactLevel, ownCrossed, quoteBuy, quoteSell, spread, depthCurve } from "@silt/lib/book.mjs"
import { priceValue, alphaFor, comparePrice, formatAmount, formatPercent, formatPrice, parseAmount, parsePrice, siltFor } from "@silt/lib/units.mjs"
import { FEE_TITLE, feeFor, feeText, offerTemplate, orderLeft } from "@silt/ui.mjs"
import { pickDefault, TradeBar, useBook } from "./Swap"

const FEE_FALLBACK = 3_100_000n
const DEPOSIT = 10_000_000n

// One price precision for the whole page: set once from this market's last price (5 significant digits, at least 2 decimals),
// so the header, chart axis, order book, best bid and ask, trades and the order form all show the same number of decimals.
const PriceDp = createContext(4)
const dpFor = (last: any) => { const v = last ? Number(last.n) / Number(last.d) : 1; return Math.min(9, Math.max(2, 4 - Math.floor(Math.log10(v > 0 ? v : 1)))) }
/** A price for an input box: exact (so it still crosses the book), but with no more zeros than the page's precision needs. */
const inputPrice = (p: any, dp: number) => { const t = priceValue(p).toFixed(9).replace(/0+$/, ""); const [i, f = ""] = t.split("."); return f.length >= dp ? t : i + "." + f.padEnd(dp, "0") }
const usePx = () => {
	const dp = useContext(PriceDp)
	return (p: any) => { if (p === null || p === undefined) return "—"; const v = typeof p === "number" ? p : priceValue(p); return v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp }) }
}
const pct = (x: number) => formatPercent(x).replace("+", "")
const num = "tabular-nums whitespace-nowrap"

type Form = { side: "buy" | "sell"; type: "limit" | "market"; price: string; amount: string }

const useTrades = (netuid: number) => {
	const { source } = useSilt()
	const [trades, setTrades] = useState<any[] | null | undefined>(undefined) // undefined = loading, null = no indexer
	useEffect(() => {
		setTrades(undefined)
		if (!source?.onTrades) return
		return source.onTrades(netuid, (t: any) => setTrades(t))
	}, [source, netuid])
	return trades
}

export const AdvancedRoute = () => {
	const { netuid } = useParams({ strict: false }) as { netuid?: string }
	const { markets, error } = useSilt()
	const nav = useNavigate()
	useEffect(() => {
		if (!netuid && markets.length) nav({ to: "/trade/$netuid/advanced", params: { netuid: String(pickDefault(markets)) }, replace: true })
	}, [netuid, markets, nav])
	if (!markets.length) return <section className="py-4"><PageHead title="Trade" sub={error ? "The market is unavailable right now." : undefined} />{error ? null : <Panel><Skeleton rows={8} /></Panel>}</section>
	if (!netuid) return null
	if (!/^\d+$/.test(netuid)) throw notFound() // #/trade/advanced is not a subnet
	if (!markets.some((m: any) => m.netuid === Number(netuid)))
		return <section className="py-4"><PageHead title={"SN" + netuid} sub="There is no subnet with this number yet." /><Link to="/trade" className="underline">All markets</Link></section>
	return <Advanced key={netuid} netuid={Number(netuid)} />
}

const Advanced = ({ netuid }: { netuid: number }) => {
	const { markets } = useSilt()
	const last = markets.find((m: any) => m.netuid === netuid)?.last
	return <PriceDp.Provider value={dpFor(last)}><AdvancedBody netuid={netuid} /></PriceDp.Provider>
}

const AdvancedBody = ({ netuid }: { netuid: number }) => {
	const dp = useContext(PriceDp)
	const { markets } = useSilt()
	const px = usePx()
	const nav = useNavigate()
	const book = useBook(netuid)
	const trades = useTrades(netuid)
	const market = markets.find((m: any) => m.netuid === netuid) ?? { netuid }
	const unit = subnetName(market)
	const [form, setForm] = useState<Form>({ side: "buy", type: "limit", price: "", amount: "" })
	const [tab, setTab] = useState("chart")
	const sp = book ? spread(book) : null
	const hide = (t: string) => (tab === t ? "" : "hidden lg:block")

	const fillFrom = (g: any, side: "ask" | "bid") => {
		setForm({ side: side === "ask" ? "buy" : "sell", type: "limit", price: inputPrice(g.exact, dp), amount: formatAmount(g.cumAlpha, { dp: 4, group: false }) })
		setTab("order")
	}

	return (
		<section className="py-4">
			<TradeBar netuid={netuid} mode="advanced" fmt={px}>
				<Head label="24 h high / low">{market.high24h ? `${px(market.high24h)} / ${px(market.low24h)}` : "—"}</Head>
				<Head label="24 h volume">{market.volume24h == null ? "—" : compact(market.volume24h) + " SILT"}</Head>
				<Head label="Spread">{sp !== null && sp !== undefined ? pct(sp) : "—"}</Head>
			</TradeBar>
			<div className="mb-3 lg:hidden">
				<Tabs label="Market panels" value={tab} onChange={setTab} options={[["chart", "Chart"], ["book", "Book"], ["trades", "Trades"], ["order", "Order"], ["orders", "My orders"]]} />
			</div>
			<div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
				<div className="grid min-w-0 content-start gap-4">
					<div className={cn("min-w-0", hide("chart"))}><ChartPanel netuid={netuid} book={book} unit={unit} last={market.last} /></div>
					<div className={cn("min-w-0", hide("orders"))}><OrdersPanel netuid={netuid} /></div>
				</div>
				<div className={cn("min-w-0", hide("book"))}><BookPanel book={book} unit={unit} netuid={netuid} onFill={fillFrom} /></div>
				<div className="grid min-w-0 content-start gap-4">
					<div className={cn("min-w-0", hide("order"))}><OrderForm netuid={netuid} book={book} unit={unit} market={market} form={form} setForm={setForm} /></div>
					<div className={cn("min-w-0", hide("trades"))}><TradesPanel trades={trades} unit={unit} /></div>
					<div className={cn("min-w-0", hide("trades"))}><BalancesPanel netuid={netuid} unit={unit} /></div>
				</div>
			</div>
			<div className="bg-card border-foreground/20 fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2 border-t p-3 lg:hidden" hidden={tab === "order"}>
				{(["buy", "sell"] as const).map((s) => <button key={s} type="button" onClick={() => { setForm({ ...form, side: s }); setTab("order"); window.scrollTo({ top: 0 }) }} className={cn("rounded-full py-3 text-[1.6rem] font-bold text-primary-foreground [html[data-mode=light]_&]:text-white", s === "buy" ? "bg-up" : "bg-down")}>{s === "buy" ? "Buy" : "Sell"} {unit}</button>)}
			</div>
			<div className="h-20 lg:hidden" />
		</section>
	)
}

const Head = ({ label, children }: { label: string; children: React.ReactNode }) => (
	<dl><dt className="text-foreground/60 text-[1.3rem] [&_*]:!no-underline hover:[&_*]:!underline"><Tip label={label} text={label === "Spread" ? "The gap between the best buy price and the best sell price. A small gap means a busy market." : label.startsWith("24 h high") ? "The highest and lowest trade prices in the last 24 hours." : label === "24 h volume" ? "SILT traded on this pair in the last 24 hours." : "How the price moved over the last 24 hours."} /></dt><dd className="text-[1.6rem] font-bold tabular-nums">{children}</dd></dl>
)

// ---- Chart --------------------------------------------------------------------------------------------
const CHARTS = () => import("../../../../vendor/lightweight-charts/lightweight-charts.standalone.production.mjs" as string)

const ChartPanel = ({ netuid, book, unit, last }: { netuid: number; book: any; unit: string; last: any }) => {
	const { source } = useSilt()
	const chartDp = useContext(PriceDp)
	const box = useRef<HTMLDivElement>(null)
	const [mode, setMode] = useState("candles")
	const [interval, setIv] = useState(3600)
	const [msg, setMsg] = useState<string | null>("Loading…")
	const [refresh, setRefresh] = useState(0)
	useEffect(() => { const t = setInterval(() => setRefresh((x) => x + 1), 60_000); return () => clearInterval(t) }, [])
	useEffect(() => {
		if (mode === "depth" || !source?.candles) return
		let dead = false
		let chart: any = null
		let retheme: () => void = () => {}
		;(async () => {
			const cs = await source.candles(netuid, interval).catch(() => null)
			if (dead) return
			if (cs === null || cs === undefined) return setMsg("Candles appear when the indexer is running. The order book and the order form work without it.")
			if (!cs.length) return setMsg("No trades yet on this pair.")
			const LC: any = await CHARTS()
			if (dead || !box.current) return
			setMsg(null)
			const dp = chartDp
			const fmt = { type: "custom", minMove: 10 ** -dp, formatter: (p: number) => (p < 0 ? "" : p.toFixed(dp)) }
			const line = () => colorNow("border")
			chart = LC.createChart(box.current, { autoSize: true, layout: { attributionLogo: false, background: { type: "solid", color: "transparent" }, textColor: colorNow("mutedForeground"), fontFamily: "Figtree, system-ui, sans-serif", fontSize: 13 }, grid: { vertLines: { color: line() }, horzLines: { color: line() } }, rightPriceScale: { borderColor: line() }, timeScale: { borderColor: line(), timeVisible: true, rightOffset: 4 }, crosshair: { mode: 1 } })
			let restyleSeries = () => {}
			if (mode === "candles") {
				const s = chart.addCandlestickSeries({ upColor: colorNow("up"), downColor: colorNow("down"), wickUpColor: colorNow("up"), wickDownColor: colorNow("down"), borderVisible: false, priceFormat: fmt })
				s.setData(cs.map((c: any) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })))
				s.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } })
				const vol = chart.addHistogramSeries({ priceScaleId: "", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false })
				vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 }, visible: false })
				const volData = () => cs.map((c: any) => ({ time: c.time, value: c.volume, color: colorNow(c.close >= c.open ? "up" : "down").replace("rgb(", "rgba(").replace(")", ",0.4)") }))
				vol.setData(volData())
				restyleSeries = () => { s.applyOptions({ upColor: colorNow("up"), downColor: colorNow("down"), wickUpColor: colorNow("up"), wickDownColor: colorNow("down") }); vol.setData(volData()) }
			} else {
				const s = chart.addLineSeries({ color: colorNow("primary"), lineWidth: 2, priceFormat: fmt })
				s.setData(cs.map((c: any) => ({ time: c.time, value: c.close })))
				restyleSeries = () => s.applyOptions({ color: colorNow("primary") })
			}
			// the chart draws on a canvas, which cannot read CSS variables: take the new colours when the theme changes
			retheme = () => {
				chart.applyOptions({ layout: { textColor: colorNow("mutedForeground") }, grid: { vertLines: { color: line() }, horzLines: { color: line() } }, rightPriceScale: { borderColor: line() }, timeScale: { borderColor: line() } })
				restyleSeries()
			}
			window.addEventListener("silt-theme", retheme)
			if (cs.length >= 40) chart.timeScale().fitContent()
			else { chart.timeScale().applyOptions({ barSpacing: 12 }); chart.timeScale().scrollToRealTime() }
		})()
		return () => { dead = true; window.removeEventListener("silt-theme", retheme); chart?.remove() }
	}, [source, netuid, interval, mode, refresh]) // eslint-disable-line react-hooks/exhaustive-deps
	return (
		<Panel>
			<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
				{mode !== "depth" ? <Tabs label="Candle interval" value={String(interval)} onChange={(v) => { setMsg("Loading…"); setIv(Number(v)) }} options={[["3600", "1h"], ["14400", "4h"], ["86400", "1d"]]} /> : <span className="text-foreground/60 text-[1.4rem]">Cumulative SILT: buys on the left, sells on the right</span>}
				<Tabs label="Chart" value={mode} onChange={(m) => { setMsg("Loading…"); setMode(m) }} options={[["candles", "Candles"], ["line", "Line"], ["depth", "Depth"]]} />
			</div>
			<div className="relative h-[48rem]">
				{mode === "depth" ? <DepthChart book={book} /> : (
					<>
						<div ref={box} className="absolute inset-0" />
						{msg ? <p className="text-foreground/60 absolute inset-0 grid place-items-center px-6 text-center text-[1.5rem]">{msg}</p> : null}
					</>
				)}
			</div>
			<p className="text-foreground/50 mt-2 text-[1.3rem]">{unit} · priced in SILT · charts by TradingView Lightweight Charts (Apache-2.0)</p>
		</Panel>
	)
}

const DepthChart = ({ book }: { book: any }) => {
	const px = usePx()
	if (!book) return <Skeleton rows={6} />
	const { bids, asks } = depthCurve(book)
	if (!bids.length && !asks.length) return <Empty>The book is empty.</Empty>
	const W = 800, H = 640, L = 70, B = 50, T = 30
	const all = [...bids, ...asks]
	const x0 = Math.min(...all.map((p) => p[0]!)), x1 = Math.max(...all.map((p) => p[0]!)), y1 = Math.max(...all.map((p) => p[1]!)) || 1
	const sx = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (W - L - 20)
	const sy = (y: number) => H - B - (y / y1) * (H - B - T)
	const path = (pts: number[][], dir: number) => {
		if (!pts.length) return ""
		let d = `M${sx(pts[0]![0]!)} ${sy(0)}`, prev = 0
		for (const [x, y] of pts) { d += ` L${sx(x!)} ${sy(prev)} L${sx(x!)} ${sy(y!)}`; prev = y! }
		return d + ` L${sx(dir < 0 ? x0 : x1)} ${sy(prev)} L${sx(dir < 0 ? x0 : x1)} ${sy(0)} Z`
	}
	const fp = (x: number) => px(x)
	const bestBid = bids[0]?.[0], bestAsk = asks[0]?.[0]
	const mid = bestBid !== undefined && bestAsk !== undefined ? (bestBid + bestAsk) / 2 : null
	const fs = 18
	return (
		<svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative depth: buy orders on the left, sell orders on the right, in SILT" className="h-full w-full">
			<path d={path(bids, -1)} fill={cv("up")} fillOpacity=".5" />
			<path d={path(asks, 1)} fill={cv("down")} fillOpacity=".5" />
			{[0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - 20} y1={sy(y1 * f)} y2={sy(y1 * f)} stroke={cv("foreground", 0.1)} /><text x={L - 8} y={sy(y1 * f) + 6} textAnchor="end" fill={cv("mutedForeground")} fontSize={fs}>{(y1 * f).toLocaleString("en-US", { maximumFractionDigits: 0 })}</text></g>)}
			<text x={L - 8} y={H - B + 6} textAnchor="end" fill={cv("mutedForeground")} fontSize={fs}>0</text>
			<text x={L} y={H - 16} fill={cv("mutedForeground")} fontSize={fs}>{fp(x0)}</text>
			<text x={W - 20} y={H - 16} textAnchor="end" fill={cv("mutedForeground")} fontSize={fs}>{fp(x1)}</text>
			{mid !== null ? <g><line x1={sx(mid)} x2={sx(mid)} y1={T} y2={H - B} stroke={cv("foreground")} strokeOpacity=".5" strokeDasharray="4 4" /><text x={sx(mid)} y={H - 16} textAnchor="middle" fill={cv("foreground")} fontSize={fs}>mid {fp(mid)}</text></g> : null}
			<text x={L} y={20} fill={cv("mutedForeground")} fontSize={fs}>SILT (cumulative)</text>
		</svg>
	)
}

// ---- Order book ---------------------------------------------------------------------------------------
const BookPanel = ({ book, unit, netuid, onFill }: { book: any; unit: string; netuid: number; onFill: (g: any, side: "ask" | "bid") => void }) => {
	const px = usePx()
	const { account } = useSilt()
	const [step, setStep] = useState<number | null>(null)
	const steps = useMemo(() => (book ? groupingSteps(book.asks[0]?.price ?? book.bids[0]?.price) : [0]), [book])
	const cur = step !== null && steps.includes(step) ? step : (steps[1] ?? 0)
	const mine = new Set<string>((account?.offers ?? []).filter((o: any) => o.netuid === netuid).map((o: any) => o.side + ":" + Number(o.price.n) / Number(o.price.d)))
	if (!book) return <Panel title="Order book"><Skeleton rows={12} rowClass="h-[2.6rem]" /></Panel>
	const asks = groupLevels(book.asks.slice(0, 40), "ask", cur).slice(0, 10)
	const bids = groupLevels(book.bids.slice(0, 40), "bid", cur).slice(0, 10)
	const max = [...asks, ...bids].reduce((s, g) => (g.silt > s ? g.silt : s), 1n)
	const first = asks[0]?.price ?? bids[0]?.price ?? 1
	const row = (g: any, side: "ask" | "bid") => {
		const own = [...mine].some((k) => k === (side === "ask" ? "Sell" : "Buy") + ":" + Number(g.exact.n) / Number(g.exact.d))
		return (
			<tr key={side + g.price} onClick={() => onFill(g, side)} title={`${g.offers} offer${g.offers > 1 ? "s" : ""}. Click to use this price.`} className="hover:bg-foreground/10 cursor-pointer" style={{ backgroundImage: `linear-gradient(to left, ${side === "ask" ? cv("down", 0.15) : cv("up", 0.15)} ${Number((g.silt * 1000n) / max) / 10}%, transparent 0)` }}>
				<td className={cn("py-0.5 pl-1", num, side === "ask" ? "text-down" : "text-up")}>{px(g.price)}{own ? <span className="text-foreground/70" title="Your order"> •</span> : null}</td>
				<td className={cn("text-right", num)}>{amount4(g.alpha)}</td>
				<td className={cn("pr-1 text-right", num)}>{amount4(g.silt)}</td>
			</tr>
		)
	}
	return (
		<Panel title="Order book" right={<OptionPill label="Group prices" value={String(cur)} onChange={(v) => setStep(Number(v))} options={steps.map((s) => [String(s), s === 0 ? "Exact prices" : "Group " + s.toPrecision(1)] as [string, string])} />}>
			<div className="overflow-x-auto"><table className="w-full text-[1.4rem]">
				<thead><tr className="text-foreground/60 text-[1.3rem]"><th className="pl-1 text-left font-normal">Price (SILT)</th><th className="text-right font-normal">{unit}</th><th className="pr-1 text-right font-normal">SILT</th></tr></thead>
				<tbody>
					<tr><td colSpan={3} className="text-down pt-1 text-[1.3rem]">Sell orders (asks)</td></tr>
					{[...asks].reverse().map((g) => row(g, "ask"))}
					<tr><td colSpan={3} className="border-foreground/10 border-y py-1 text-center text-[1.4rem]">
						{book.asks[0] && book.bids[0] ? <>{px(book.asks[0].price)} <span className="text-foreground/60 text-[1.3rem]">spread {pct(spread(book)!)}</span></> : <span className="text-foreground/60">{!book.asks[0] && !book.bids[0] ? "Empty book" : !book.bids[0] ? "No buy orders" : "No sell orders"}</span>}
					</td></tr>
					<tr><td colSpan={3} className="text-up pt-1 text-[1.3rem]">Buy orders (bids)</td></tr>
					{bids.map((g) => row(g, "bid"))}
				</tbody>
			</table></div>
			<p className="text-foreground/60 mt-2 text-[1.3rem]">Click a level to fill the order form. • marks your own orders.</p>
		</Panel>
	)
}

// ---- Order form ---------------------------------------------------------------------------------------
const OrderForm = ({ netuid, book, unit, market, form, setForm }: { netuid: number; book: any; unit: string; market: any; form: Form; setForm: (f: Form) => void }) => {
	const dp = useContext(PriceDp)
	const px = usePx()
	const { source, markets, account, wallet, walletState: w } = useSilt()
	const { send, state, busy, clear } = useSendTx()
	const [confirm, setConfirm] = useState<{ key: string; impact: number } | null>(null)
	const [, tick] = useState(0)
	const ctx = useRef<any>({})
	ctx.current = { source, markets, account, wallet, marketOf: (n: number) => markets.find((m: any) => m.netuid === n) ?? null }
	const connected = w.status === "connected"
	const set = (p: Partial<Form>) => { setForm({ ...form, ...p }); setConfirm(null) }
	const a = account
	const al = a?.alpha?.find((x: any) => x.netuid === netuid)
	const qty = parseAmount(form.amount)
	const limit = form.type === "limit" ? parsePrice(form.price, form.side === "buy" ? "down" : "up") : null
	const mine: any[] | null = !connected ? [] : Array.isArray(a?.offers) ? a.offers.filter((o: any) => o.netuid === netuid) : null
	const open = book ? excludeOwn(book, form.side, mine ?? []) : null
	let q: any = null, total: bigint | null = null, crossing: any = null, eff: { impact: number | null; vsLast: number | null } = { impact: null, vsLast: null }, guard: any = null, cancels: any[] = []
	if (qty && open) {
		if (form.type === "market") {
			q = form.side === "buy" ? quoteBuy(open, { receive: qty }) : quoteSell(open, { spend: qty })
			total = q.silt; eff = effectiveImpact(q, market.last); guard = guardPrice(q, 100, form.side); cancels = ownCrossed(mine ?? [], form.side, guard)
		} else if (limit) {
			total = siltFor(qty, limit, form.side === "buy" ? "up" : "down")
			const best = form.side === "buy" ? open.asks[0]?.price : open.bids[0]?.price
			cancels = ownCrossed(mine ?? [], form.side, limit)
			if (best && (form.side === "buy" ? comparePrice(best, limit) <= 0 : comparePrice(best, limit) >= 0))
				crossing = form.side === "buy" ? quoteBuy({ asks: open.asks.filter((l: any) => comparePrice(l.price, limit) <= 0) }, { spend: total }) : quoteSell({ bids: open.bids.filter((l: any) => comparePrice(l.price, limit) >= 0) }, { spend: qty })
		}
	}
	let limitWarning: string | null = null
	if (form.type === "limit" && limit && qty) {
		const lv = Number(limit.n) / Number(limit.d), lastV = market.last ? Number(market.last.n) / Number(market.last.d) : null
		const best = form.side === "buy" ? open?.asks[0]?.price : open?.bids[0]?.price
		const bestV = best ? Number(best.n) / Number(best.d) : null
		if (crossing && form.side === "buy") limitWarning = `Your buy limit crosses the book. The chain spends all ${amount4(total!)} SILT this order sends while offers are at or below your price, so it can buy more than the ${amount4(qty)} ${unit} you typed. To get close to that amount, use a Market order.`
		else if (crossing) limitWarning = `Your ${form.side} limit crosses the book, so it will fill straight away at the book’s prices.`
		else if (lastV && Math.abs(lv - lastV) / lastV > 0.1) limitWarning = `Your ${form.side} limit is ${Math.round((Math.abs(lv - lastV) / lastV) * 100)}% ${lv > lastV ? "above" : "below"} the last price${bestV ? "" : ""}. Check the price.`
	}
	const avail: bigint | null = form.side === "buy" ? (a?.free ?? null) : (al?.free ?? (a ? 0n : null))
	const feeMax = feeFor(ctx.current, offerTemplate(netuid, form.side), () => tick((x) => x + 1))
	const FEE = feeMax ?? FEE_FALLBACK
	const level = impactLevel(eff.impact)
	const key = form.side + ":" + netuid + ":" + String(qty ?? "")
	const confirmed = !!confirm && confirm.key === key && eff.impact !== null && eff.impact <= confirm.impact + 0.0005
	const sideWord = form.side === "buy" ? "Buy" : "Sell"

	let label = `${sideWord} ${unit}`, reason: string | null = null, disabled = true, action: (() => void) | null = null
	if (!connected) { disabled = false; action = () => wallet?.connect(); label = "Connect Silt Wallet" }
	else if (mine === null) reason = "Reading your open orders…"
	else if (!qty) reason = "Enter an amount"
	else if (form.type === "limit" && !limit) reason = "Enter a price"
	else if (form.type === "market" && !q?.complete) reason = "Not enough on the book to fill this amount"
	else if (form.side === "buy" && avail !== null && total! + FEE + DEPOSIT > avail) reason = "Not enough SILT"
	else if (form.side === "sell" && avail !== null && qty! > avail) reason = `Not enough free ${unit}`
	else if (form.side === "sell" && a && a.free < FEE + DEPOSIT) reason = "Not enough SILT for the fee and order deposit"
	else if (form.type === "market" && level === "high" && !confirmed) { disabled = false; action = () => setConfirm({ key, impact: eff.impact! }); label = `Price impact ${pct(eff.impact!)}: review` }
	else { disabled = false; action = place; label = form.type === "market" ? (level === "high" ? "Confirm: " : "") + `${sideWord} ${amount4(qty)} ${unit} now` : `Place ${form.side} order` }
	const over = !!reason && /^Not enough|^Not enough on/.test(reason)

	async function place() {
		const side = form.side === "buy" ? "Buy" : "Sell"
		let args: any, what: string
		if (form.type === "market") {
			args = { netuid, side, amount: String(form.side === "buy" ? q.silt : qty), price: guard, stake_to: null, from_hotkey: null, on_limit: "Cancel" }
			what = `${side} ${amount4(qty!)} ${unit} now`
		} else {
			args = { netuid, side, amount: String(form.side === "buy" ? total : qty), price: limit, stake_to: null, from_hotkey: null, on_limit: "Rest" }
			what = `${side} ${amount4(qty!)} ${unit} at ${px(limit)}`
		}
		await send({ pallet: "OrderBook", method: "place_offer", args }, { what, requested: BigInt(args.amount), onInBlock: () => { setForm({ ...form, amount: "" }); setConfirm(null) } })
	}
	const pctFill = (p: bigint) => {
		if (avail === null) return
		if (form.side === "sell") return set({ amount: formatAmount((avail * p) / 100n, { dp: 4, group: false }) })
		const usable = avail > FEE + DEPOSIT ? ((avail - FEE - DEPOSIT) * p) / 100n : 0n
		const at = limit ?? book?.asks[0]?.price ?? null
		set({ amount: at && open ? formatAmount(form.type === "market" ? quoteBuy(open, { spend: usable }).alpha : alphaFor(usable, at), { dp: 4, group: false }) : "" })
	}
	const input = "bg-card w-full min-w-0 rounded-xl border px-3 py-2 text-[1.8rem] outline-none"
	const row = (k: React.ReactNode, v: React.ReactNode) => <div className="border-foreground/5 flex justify-between gap-3 border-b py-1.5 last:border-0"><dt className="text-foreground/60">{k}</dt><dd className="text-right">{v}</dd></div>
	return (
		<Panel>
			<div className="mb-3 grid grid-cols-2 gap-2" role="tablist" aria-label="Side">
				{(["buy", "sell"] as const).map((s) => (
					<button key={s} type="button" role="tab" aria-selected={form.side === s} onClick={() => set({ side: s })} className={cn("rounded-full border py-2 text-[1.6rem] font-bold", form.side === s ? (s === "buy" ? "border-up bg-up text-primary-foreground [html[data-mode=light]_&]:text-white" : "border-down bg-down text-primary-foreground [html[data-mode=light]_&]:text-white") : "border-foreground/20 text-foreground/70")}>{s === "buy" ? "Buy" : "Sell"}</button>
				))}
			</div>
			<div className="mb-3"><Tabs label="Order type" value={form.type} onChange={(t) => set({ type: t })} options={[["limit", "Limit"], ["market", "Market"]]} /></div>
			<div className="grid gap-3 text-[1.5rem]">
				{form.type === "limit" ? (
					<div className="block"><span className="text-foreground/60 flex items-center justify-between text-[1.3rem]"><label htmlFor="adv-price">Price (SILT per {unit})</label>
						{(form.side === "buy" ? book?.asks[0] : book?.bids[0]) ? <button type="button" className="bg-foreground/10 hover:bg-foreground/20 rounded-full px-2 py-0.5 font-bold" onClick={() => set({ price: inputPrice((form.side === "buy" ? book.asks[0] : book.bids[0]).price, dp) })}>{form.side === "buy" ? "Best ask " : "Best bid "}{px((form.side === "buy" ? book.asks[0] : book.bids[0]).price)}</button> : null}</span>
						<span className={cn(input, "border-control flex items-center gap-2")}><input id="adv-price" inputMode="decimal" autoComplete="off" aria-label="Price in SILT" placeholder="0.0000" value={form.price} onChange={(e) => set({ price: e.target.value })} className="min-w-0 flex-1 bg-transparent outline-none" /><span className="text-foreground/60 text-[1.4rem]">SILT</span></span></div>
				) : <p className="text-foreground/60 text-[1.4rem]"><Tip label="Market: fills now at the best prices." text="Fills now at the best prices, up to 1% past the last level the quote needs. Unlike Swap, an order that the price limit stops part-way keeps the rest on the book as an open order; Swap refuses an amount the book can’t fill." /></p>}
				<label className="block"><span className="text-foreground/60 text-[1.3rem]">Amount ({unit})</span>
					<span className={cn(input, "flex items-center gap-2", over ? "border-down" : "border-control")}><input inputMode="decimal" autoComplete="off" aria-label="Amount" placeholder="0.0000" value={form.amount} onChange={(e) => set({ amount: e.target.value })} className="min-w-0 flex-1 bg-transparent outline-none" /><span className="text-foreground/60 text-[1.4rem]">{unit}</span></span></label>
				<div className="flex gap-2">{[25n, 50n, 75n, 100n].map((p) => <button key={String(p)} type="button" disabled={avail === null} onClick={() => pctFill(p)} className="bg-foreground/10 hover:bg-foreground/20 flex-1 rounded-full py-1 text-[1.4rem] font-bold disabled:opacity-40">{String(p)}%</button>)}</div>
				{limitWarning ? <p className="border-warn/40 bg-warn/10 text-warn rounded-lg border px-3 py-2 text-[1.4rem]">{limitWarning}</p> : null}
				{book && !book.asks.length && !book.bids.length ? <p className="text-foreground/70 text-[1.4rem]">No orders yet: your limit order sets the first price.</p> : null}
				<dl>
					{row("Available", avail === null ? "—" : amount4(avail) + " " + (form.side === "buy" ? "SILT" : unit))}
					{row("Total", total === null ? "—" : (form.type === "market" ? "≈ " : "") + amount4(total) + " SILT")}
					{form.type === "market" && q?.complete ? row(<Tip label="Price impact" text="How much worse your average price is than the best price now, or than the last trade price, whichever is bigger." />, <span className={level === "high" ? "text-down" : level === "medium" ? "text-warn" : ""}>{pct(eff.impact ?? 0)}</span>) : null}
					{form.type === "market" && guard ? row(<Tip label={form.side === "buy" ? "Highest price you pay" : "Lowest price you accept"} text="1% past the worst price your order needs. Anything the book can’t fill at this price or better stays on the book as an open order." />, formatPrice(guard) + " SILT") : null}
					{cancels.length ? row(<Tip label="Cancels your own order" text="Silt never trades you against yourself. Your own offers at this price or better are cancelled and refunded first, and the order fills from other people’s offers." />, cancels.map((o) => orderLeft(ctx.current, o)).join("; ")) : null}
					{crossing && form.side === "buy" ? row("Most it spends now", `${amount4(crossing.silt)} SILT`) : null}
					{crossing && form.side === "buy" ? row("May buy up to", `${amount4(crossing.alpha)} ${unit}, more than you typed if the price is below your limit`) : null}
					{crossing && form.side === "sell" ? row("Fills now", `${amount4(crossing.alpha)} ${unit}; the rest rests on the book`) : null}
					{form.type === "limit" ? row(<Tip label="Order deposit" text="Every resting order holds a small SILT deposit so the book can’t be spammed. You get it back in full when the order fills or you cancel it." />, amount(DEPOSIT) + " SILT, returned") : null}
					{row(<WithTip text={FEE_TITLE}><span>Network fee</span></WithTip>, feeText(feeMax))}
				</dl>
				{q?.complete && level !== "low" && eff.impact !== null && form.type === "market" ? (
					<p className={cn("rounded-lg border px-3 py-2 text-[1.4rem]", level === "high" ? "border-down/40 bg-down/10 text-down" : "border-warn/40 bg-warn/10 text-warn")}>{level === "high" ? "High price impact" : "Price impact"}: you {form.side === "buy" ? "pay" : "get"} about {pct(eff.impact)} {form.side === "buy" ? "above" : "below"} the best price.{level === "high" ? " You will be asked to confirm." : ""}</p>
				) : null}
				<ActionButton className="w-full !py-3 !text-[1.6rem]" disabled={disabled || busy} onClick={() => action?.()}>{busy ? "Waiting for Silt Wallet…" : label}</ActionButton>
				{reason ? <p className={cn("-mt-1 text-center text-[1.4rem]", over ? "text-down" : "text-foreground/70")}>{reason}</p> : null}
			</div>
			<TxResult state={state} />
			{state.kind !== "idle" ? <button type="button" onClick={clear} className="text-foreground/50 mt-1 text-[1.3rem] underline">Dismiss</button> : null}
		</Panel>
	)
}

// ---- Trades, balances, my orders ----------------------------------------------------------------------
const TradesPanel = ({ trades, unit }: { trades: any[] | null | undefined; unit: string }) => { const px = usePx(); return (
	<Panel title="Recent trades">
		{trades === undefined ? <Skeleton rows={6} rowClass="h-[2.6rem]" /> : trades === null ? <Empty>Recent trades appear when the indexer is running.</Empty> : !trades.length ? <Empty>No trades yet.</Empty> : (
			<div className="overflow-x-auto"><table className="w-full text-[1.4rem]">
				<thead><tr className="text-foreground/60 text-[1.3rem]"><th className="text-left font-normal">Price (SILT)</th><th className="text-left font-normal">Side</th><th className="text-right font-normal">{unit}</th><th className="text-right font-normal">Age</th></tr></thead>
				<tbody>{trades.slice(0, 14).map((t, i) => (
					<tr key={i}><td className={cn("py-0.5", num, t.side === "Buy" ? "text-up" : "text-down")}>{px(t.price)}</td><td className={t.side === "Buy" ? "text-up" : "text-down"}>{t.side}</td><td className={cn("text-right", num)}>{amount4(t.alpha)}</td><td className={cn("text-foreground/60 text-right", num)} title={"Block " + t.block?.toLocaleString("en-US")}>{t.time ? <Ago ms={t.time} /> : t.block?.toLocaleString("en-US")}</td></tr>
				))}</tbody>
			</table></div>
		)}
	</Panel>
)
}

const BalancesPanel = ({ netuid, unit }: { netuid: number; unit: string }) => {
	const { account: a, walletState: w, wallet } = useSilt()
	const al = a?.alpha?.find((x: any) => x.netuid === netuid)
	return (
		<Panel title="Balances">
			{w.status !== "connected" ? <p className="text-foreground/60 text-[1.4rem]"><button type="button" className="underline" onClick={() => wallet?.connect()}>Connect Silt Wallet</button> to see balances.</p> : (
				<dl className="text-[1.5rem]">
					<div className="flex justify-between py-1"><dt className="text-foreground/60">SILT</dt><dd className={num}>{a ? amount4(a.free) : "—"}</dd></div>
					<div className="flex justify-between py-1"><dt className="text-foreground/60">{unit}</dt><dd className={num}>{amount4(al?.free ?? 0n)}</dd></div>
					<div className="flex justify-between py-1"><dt className="text-foreground/60">{unit} staked</dt><dd className={num}>{amount4(al?.staked ?? 0n)}</dd></div>
				</dl>
			)}
		</Panel>
	)
}

const OrdersPanel = ({ netuid }: { netuid: number }) => {
	const dp = useContext(PriceDp)
	const px = usePx()
	const { source, markets, account: a, walletState: w, wallet } = useSilt()
	const off = useHeightOffset()
	const { send, state, busy } = useSendTx()
	const [tab, setTab] = useState("open")
	const [history, setHistory] = useState<any[] | false | null>(null)
	const [editing, setEditing] = useState<string | null>(null)
	const [confirmAll, setConfirmAll] = useState(false)
	const [edit, setEdit] = useState({ price: "", amount: "" })
	const connected = w.status === "connected"
	const offers: any[] = a?.offers ?? []
	useEffect(() => {
		if (tab !== "history" || !connected || !source?.activity) return
		let dead = false
		source.activity(w.address).then((r: any) => !dead && setHistory(r ?? false), () => !dead && setHistory(false))
		return () => { dead = true }
	}, [tab, connected, source, w.address, a])
	const cancel = (o: any) => send({ pallet: "OrderBook", method: "cancel_offer", args: { offer_id: String(o.id) } }, { what: `Cancel ${o.side.toLowerCase()} order #${o.id}` })
	const cancelAll = async () => { for (const o of [...offers]) { const r = await cancel(o); if (r.status === "rejected") break } }
	const save = async (o: any) => {
		const p = parsePrice(edit.price, o.side === "Buy" ? "down" : "up"), amt = parseAmount(edit.amount)
		if (!p || amt === null) return
		setEditing(null)
		await send({ pallet: "OrderBook", method: "update_offer", args: { offer_id: String(o.id), new_amount: String(amt), new_price: p } }, { what: `Change order #${o.id}` })
	}
	const nameOf = (n: number) => subnetName(markets.find((m: any) => m.netuid === n) ?? { netuid: n })
	const ctx = { marketOf: (n: number) => markets.find((m: any) => m.netuid === n) ?? null }
	return (
		<Panel>
			<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
				<Tabs label="Your orders" value={tab} onChange={setTab} options={[["open", `Open orders (${offers.length})`], ["history", "Order history"]]} />
				{tab === "open" && offers.length > 1 ? (confirmAll ? <span className="flex items-center gap-2 text-[1.4rem]">Cancel all {offers.length} orders? <ActionButton small variant="caution" disabled={busy} onClick={() => { setConfirmAll(false); cancelAll() }}>Yes, cancel all</ActionButton><button type="button" className="underline" onClick={() => setConfirmAll(false)}>No</button></span> : <ActionButton small variant="caution" disabled={busy} onClick={() => setConfirmAll(true)}>Cancel all</ActionButton>) : null}
			</div>
			{!connected ? <Empty><button type="button" className="underline" onClick={() => wallet?.connect()}>Connect Silt Wallet</button> to see and manage your orders.</Empty>
			: tab === "history" ? (
				history === null ? <Skeleton rows={4} /> : history === false ? <Empty>Order history appears when the indexer is running.</Empty> : (
					<DataTable rowKey={(r: any) => r.hash ?? r.block + r.summary} rows={history.filter((r: any) => /buy|sell|swap|order/i.test(r.kind))} empty="No orders yet." columns={[
						{ key: "kind", label: "Order", cell: (r: any) => <b>{r.kind}</b> },
						{ key: "s", label: "Details", cell: (r: any) => r.summary },
						{ key: "b", label: "Block", num: true, hideOnPhone: true, cell: (r: any) => (r.block ? shownHeight(r.block, off).toLocaleString("en-US") : "—") },
						{ key: "st", label: "Status", cell: (r: any) => (r.status === "final" ? "confirmed" : r.status) },
					]} />
				)
			) : (
				<DataTable rowKey={(o: any) => String(o.id)} rows={offers} empty="No open orders." columns={[
					{ key: "pair", label: "Pair", cell: (o: any) => <WithTip text={o.block ? "Placed at block " + shownHeight(o.block, off).toLocaleString("en-US") : undefined}><Link to="/trade/$netuid/advanced" params={{ netuid: String(o.netuid) }} className="whitespace-nowrap underline">{nameOf(o.netuid)}</Link></WithTip> },
					{ key: "side", label: "Side", cell: (o: any) => <span className={o.side === "Buy" ? "text-up" : "text-down"}>{o.side}</span> },
					{ key: "price", label: "Price", num: true, cell: (o: any) => editing === String(o.id) ? <input aria-label="Price" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} className="bg-card border-control w-24 rounded border px-2 py-1" /> : px(o.price) },
					{ key: "left", label: "Left", num: true, cell: (o: any) => editing === String(o.id) ? <input aria-label="Amount" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} className="bg-card border-control w-24 rounded border px-2 py-1" /> : orderLeft(ctx, o) },
					{ key: "filled", label: "Filled", num: true, hideOnPhone: true, cell: (o: any) => (o.original ? pct(Number(o.original - o.amount) / Number(o.original)) : "—") },
					{ key: "act", label: <span className="sr-only">Actions</span>, cell: (o: any) => editing === String(o.id) ? (
						<span className="flex gap-2"><ActionButton small disabled={busy} onClick={() => save(o)}>Save</ActionButton><button type="button" className="underline" onClick={() => setEditing(null)}>Keep</button></span>
					) : (
						<span className="flex gap-2"><ActionButton small variant="outline" disabled={busy} onClick={() => { setEditing(String(o.id)); setEdit({ price: inputPrice(o.price, dp), amount: formatAmount(o.amount, { dp: 9, group: false }) }) }}>Edit</ActionButton><ActionButton small variant="danger" disabled={busy} onClick={() => cancel(o)}>Cancel</ActionButton></span>
					) },
				]} />
			)}
			<TxResult state={state} />
			{tab === "open" && connected ? <p className="text-foreground/60 mt-3 text-[1.3rem]">Editing keeps your place in the queue only when you lower the amount at the same price. Cancelling returns the escrow and the 0.01 SILT deposit.</p> : null}
		</Panel>
	)
}
