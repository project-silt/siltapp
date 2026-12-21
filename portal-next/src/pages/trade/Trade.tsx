import { Link, useNavigate } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { Change, changeOver, Sparkline, useSpark } from "@/components/silt/Spark"
import { Avatar, DataTable, Empty, ErrorBox, inputCls, NoSubnets, PageHead, Panel, ReadNote, Skeleton, Stat, Tabs, Tip, WithTip, DailyYield } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { useValidatorYields, YIELD_TIP } from "@/pages/trade/ValidatorYields"
import { amount, compact, price, priceValue, shortAddress, siltFor, subnetName } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

const FAV = "siltapp.portal.favourites"
const NEW_BLOCKS = 7 * 28_800 // registered in the last 7 days at 3 s blocks
const loadFavs = (): Set<number> => { try { return new Set(JSON.parse(localStorage.getItem(FAV) ?? "[]")) } catch { return new Set() } }

const Trend = ({ netuid }: { netuid: number }) => {
	const pts = useSpark(netuid)
	return pts ? (
		<span className="flex items-center gap-2">
			<Sparkline points={pts} />
			<span className="w-20 text-right"><Change x={changeOver(pts, 24 * 7)} /></span>
		</span>
	) : <span className="text-foreground/40">{pts === null ? "" : "…"}</span>
}

/** A news-style ticker: the markets scroll slowly and without end, stop while you point at or tab into it, and each opens its market. Still (and wrapping) when motion is reduced. */
const Ticker = ({ rows }: { rows: any[] }) => {
	const item = (m: any, copy: boolean) => (
		<Link key={(copy ? "c" : "o") + m.netuid} to="/trade/$netuid" params={{ netuid: String(m.netuid) }} tabIndex={copy ? -1 : undefined} className="bg-card border-foreground/10 hover:border-foreground/40 flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full border py-2 pl-2 pr-4 text-base">
			<Avatar glyph={m.glyph} name={m.ticker || m.name} netuid={m.netuid} size={2.6} />
			<b>{subnetName(m)}</b><span className="tabular-nums">{m.last ? price(m.last) : "—"}</span><Change x={m.change24h} />
		</Link>
	)
	return (
		<div className="ticker mb-4 overflow-hidden" role="region" aria-label="Market ticker: every market's price and 24 h change">
			<div className="ticker-track flex w-max motion-reduce:w-auto" style={{ ["--ticker-time" as any]: Math.max(30, rows.length * 4) + "s" }}>
				<div className="flex gap-3 pr-3 motion-reduce:flex-wrap">{rows.map((m) => item(m, false))}</div>
				<div aria-hidden className="flex gap-3 pr-3 motion-reduce:hidden">{rows.map((m) => item(m, true))}</div>
			</div>
		</div>
	)
}

const Movers = ({ title, rows }: { title: string; rows: any[] }) => (
	<Panel title={title}>
		{rows.length ? (
			<table className="w-full text-sm">
				<tbody>
					{rows.map((m) => (
						<tr key={m.netuid} className="border-foreground/5 border-b last:border-0">
							<td className="py-2"><Link to="/trade/$netuid" params={{ netuid: String(m.netuid) }} className="font-bold hover:underline">{subnetName(m)}</Link></td>
							<td className="py-2 text-right whitespace-nowrap">{price(m.last)}</td>
							<td className="py-2 text-right whitespace-nowrap"><Change x={m.change24h} /></td>
						</tr>
					))}
				</tbody>
			</table>
		) : <p className="text-foreground/60 text-sm">None in the last 24 hours.</p>}
	</Panel>
)

// Every SILT/alpha pair: filter bar, search, the table, top gainers and losers.
export const TradePage = () => {
	const { markets: marketList, source, error } = useSilt()
	const nav = useNavigate()
	// Markets and subnets are one list: every subnet, with its market's numbers.
	const yields = useValidatorYields()
	const subnets = useRead<any[]>(source ? () => source.subnets() : null, [source], { every: 30_000 })
	const markets = useMemo(() => {
		const by = new Map<number, any>((subnets.data ?? []).map((x: any) => [x.netuid, x]))
		const rows = marketList.map((m: any) => ({ ...(by.get(m.netuid) ?? {}), ...m }))
		for (const x of subnets.data ?? []) if (!marketList.some((m: any) => m.netuid === x.netuid)) rows.push({ ...x, cap: x.last ? siltFor(x.supply, x.last) : null, volume24h: null, change24h: null })
		return rows
	}, [marketList, subnets.data])
	const [filter, setFilter] = useState("all")
	const [q, setQ] = useState("")
	const [favs, setFavs] = useState(loadFavs)
	const toggle = (n: number) => setFavs((f) => {
		const x = new Set(f); x.has(n) ? x.delete(n) : x.add(n)
		try { localStorage.setItem(FAV, JSON.stringify([...x])) } catch { /* private mode */ }
		return x
	})
	const best = source?.head?.()?.best ?? 0
	const loaded = !!subnets.data // the read finished (an empty list counts: no subnet is registered yet)
	const none = loaded && !markets.length

	const rows = useMemo(() => {
		const t = q.trim().toLowerCase().replace(/^sn\s*/, "")
		return markets.filter((m: any) =>
			(filter === "all" || (filter === "fav" ? favs.has(m.netuid) : m.registeredAt && best - m.registeredAt < NEW_BLOCKS)) &&
			(!t || String(m.netuid) === t || [m.ticker, m.name].some((x) => x && String(x).toLowerCase().includes(t))))
	}, [markets, filter, q, favs, best])

	const traded = markets.filter((m: any) => m.last)
	const vol = traded.reduce((s: bigint, m: any) => s + (m.volume24h ?? 0n), 0n)
	const indexed = markets.some((m: any) => m.volume24h !== null)
	const moved = traded.filter((m: any) => typeof m.change24h === "number")
	const gainers = moved.filter((m: any) => m.change24h > 0).sort((a: any, b: any) => b.change24h - a.change24h).slice(0, 5)
	const losers = moved.filter((m: any) => m.change24h < 0).sort((a: any, b: any) => a.change24h - b.change24h).slice(0, 5)

	return (
		<section className="py-4">
			<PageHead title="Trade" sub={none ? "Every subnet has its own market." : loaded ? `${markets.length} subnets, each with its own market${indexed ? ` · ${compact(vol)} SILT volume 24 h · ${traded.reduce((s: number, m: any) => s + (m.trades24h ?? 0), 0).toLocaleString("en-US")} trades` : ""}` : error ? "Markets are unavailable right now." : "Loading markets…"} />
			{traded.length ? <Ticker rows={[...traded].sort((a: any, b: any) => Number(b.cap ?? 0) - Number(a.cap ?? 0))} /> : null}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1600px]:grid-cols-[minmax(0,1fr)_20rem]">
				<Panel>
					{none ? <NoSubnets what="No markets yet. Every subnet has its own market, and no subnet is registered." /> : <>
					<div className="mb-1 flex flex-wrap items-center justify-between gap-3">
						<Tabs label="Filter markets" value={filter} onChange={setFilter} options={[["all", "All"], ["fav", "★ Starred"], ["new", "New"]]} />
						<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subnets" aria-label="Search markets" className={cn(inputCls, "w-64 max-w-full")} />
					</div>
					<p className="text-foreground/70 mb-3 text-[1.7rem] leading-snug">{filter === "new" ? "New: subnets registered in the last 7 days." : filter === "fav" ? "Starred: the pairs you marked with ☆ (kept on this device)." : "All: every subnet’s SILT pair."}</p>
					<ReadNote read={subnets} className="mb-2" />
					{!loaded && error ? <ErrorBox onRetry={subnets.retry}>Couldn’t read the markets from the chain after several tries.</ErrorBox> : !loaded ? <Skeleton rows={16} rowClass="h-[4rem]" /> : (
						<DataTable
							rows={rows}
							rowKey={(m: any) => String(m.netuid)}
							empty={filter === "fav" ? "No starred pairs yet: tap ☆ on a market." : filter === "new" ? "No subnet registered in the last 7 days." : q ? `No market matches “${q}”.` : "No subnets yet."}
							defaultSort={{ key: "cap", dir: -1 }}
							onRowClick={(m: any) => nav({ to: "/trade/$netuid", params: { netuid: String(m.netuid) } })}
							columns={[
								{ key: "pair", label: "Subnet", sticky: true, sort: (m: any) => m.netuid, cell: (m: any) => (
									<span className="flex w-full items-center gap-1 overflow-hidden">
										<button type="button" aria-pressed={favs.has(m.netuid)} aria-label={"Star " + subnetName(m)} className="-ml-2 grid h-11 w-11 shrink-0 place-items-center text-lg" onClick={(e) => { e.stopPropagation(); toggle(m.netuid) }}>{favs.has(m.netuid) ? "★" : "☆"}</button>
										<span className="flex min-w-0 flex-1 flex-col">
											<span className="flex min-w-0 items-center gap-2.5"><Avatar glyph={m.glyph} name={m.ticker || m.name} netuid={m.netuid} /><b className="truncate">{subnetName(m)}</b></span>
											<span className="flex min-w-0 items-center gap-2 text-sm"><span className="text-foreground/60 shrink-0 max-md:hidden">SN{m.netuid} ·</span><Link to="/subnets/$netuid" params={{ netuid: String(m.netuid) }} onClick={(e) => e.stopPropagation()} className="text-foreground/50 hover:text-foreground shrink-0 whitespace-nowrap underline-offset-4 hover:underline"><span className="max-md:hidden">Subnet </span>details ↗</Link></span>
										</span>
									</span>
								) },
								{ key: "cap", label: "Market cap (SILT)", num: true, sort: (m: any) => (m.cap === null ? null : Number(m.cap)), cell: (m: any) => (m.cap === null ? "—" : compact(m.cap)) },
								{ key: "last", label: "Price (SILT)", num: true, sort: (m: any) => (m.last ? priceValue(m.last) : null), cell: (m: any) => (m.last ? price(m.last) : "—") },
								{ key: "change", label: "24 h", num: true, sort: (m: any) => m.change24h ?? null, cell: (m: any) => <Change x={m.change24h} /> },
								{ key: "spark", label: "7 d trend", cell: (m: any) => <Trend netuid={m.netuid} /> },
								{ key: "depth", label: <Tip label="Depth ±2% bid / ask (SILT)" text="How much SILT is waiting to buy (bid) and to sell (ask) within 2% of the middle price, and the gap between the best buy and sell prices (spread). More depth and a smaller spread mean bigger orders move the price less." />, num: true, sort: (m: any) => m.spread ?? null, cell: (m: any) => (m.depth && (m.depth.bid || m.depth.ask) ? <span className="flex flex-col items-end"><span>{compact(m.depth.bid)} / {compact(m.depth.ask)}</span>{m.spread === null || m.spread === undefined ? null : <span className="text-foreground/60 text-sm">spread {(m.spread * 100).toFixed(2)}%</span>}</span> : <span className="text-foreground/60 text-sm">none within 2%</span>) },
								{ key: "volume", label: "24 h volume (SILT)", num: true, sort: (m: any) => (m.volume24h === null ? null : Number(m.volume24h)), cell: (m: any) => (m.volume24h === null ? "—" : compact(m.volume24h)) },
								{ key: "issued", label: "Issued per day", num: true, sort: (m: any) => (m.emissionPerDay === null || m.emissionPerDay === undefined ? null : Number(m.emissionPerDay)), cell: (m: any) => (m.emissionPerDay === null || m.emissionPerDay === undefined ? "—" : compact(m.emissionPerDay)) },
								{ key: "yield", label: <Tip label="Daily yield" text={YIELD_TIP + " The figure is the best validator’s; open the market to see every validator."} />, num: true, sort: (m: any) => yields.data?.get(m.netuid)?.[0]?.rate ?? null, cell: (m: any) => { const b = yields.data?.get(m.netuid)?.[0]; return b ? <WithTip text={"Best validator: " + shortAddress(b.hotkey)}><DailyYield yearly={b.rate * 365} /></WithTip> : "—" } },
								{ key: "supply", label: "Circulating supply", num: true, sort: (m: any) => (m.supply === null || m.supply === undefined ? null : Number(m.supply)), cell: (m: any) => (m.supply === null || m.supply === undefined ? "—" : compact(m.supply)) },
							]}
						/>
					)}
					</>}
				</Panel>
				<div className="hidden gap-4 min-[1600px]:grid">
					{gainers.length ? <Movers title="Top gainers" rows={gainers} /> : null}
					{losers.length ? <Movers title="Top losers" rows={losers} /> : null}
				</div>
			</div>
			<p className="text-foreground/70 mt-3 text-base">Market cap = subnet tokens in circulation × last price. Prices update every block; “—” means the pair has never traded.</p>
		</section>
	)
}
