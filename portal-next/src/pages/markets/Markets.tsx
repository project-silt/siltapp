import { Link, useNavigate } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { Change, changeOver, Sparkline, useSpark } from "@/components/silt/Spark"
import { DataTable, Empty, ErrorBox, inputCls, PageHead, Panel, Skeleton, Tabs, Tip } from "@/components/silt/ui"
import { compact, price, priceValue, subnetName } from "@/lib/format"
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

const Strip = ({ rows }: { rows: any[] }) => (
	<div className="flex gap-2 overflow-x-auto pb-1 min-[1600px]:hidden">
		{rows.map((m) => (
			<Link key={m.netuid} to="/subnets/$netuid" params={{ netuid: String(m.netuid) }} className="bg-card border-foreground/10 flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm">
				<b>{subnetName(m)}</b><Change x={m.change24h} />
			</Link>
		))}
	</div>
)

const Movers = ({ title, rows }: { title: string; rows: any[] }) => (
	<Panel title={title}>
		{rows.length ? (
			<table className="w-full text-sm">
				<tbody>
					{rows.map((m) => (
						<tr key={m.netuid} className="border-foreground/5 border-b last:border-0">
							<td className="py-2"><Link to="/subnets/$netuid" params={{ netuid: String(m.netuid) }} className="font-bold hover:underline">{subnetName(m)}</Link></td>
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
export const MarketsPage = () => {
	const { markets, source, error } = useSilt()
	const nav = useNavigate()
	const [filter, setFilter] = useState("all")
	const [q, setQ] = useState("")
	const [favs, setFavs] = useState(loadFavs)
	const toggle = (n: number) => setFavs((f) => {
		const x = new Set(f); x.has(n) ? x.delete(n) : x.add(n)
		try { localStorage.setItem(FAV, JSON.stringify([...x])) } catch { /* private mode */ }
		return x
	})
	const best = source?.head?.()?.best ?? 0
	const loaded = markets.length > 0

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
			<PageHead title="Markets" sub={loaded ? `${markets.length} pairs${indexed ? ` · ${compact(vol)} SILT volume 24 h · ${traded.reduce((s: number, m: any) => s + (m.trades24h ?? 0), 0).toLocaleString("en-US")} trades` : ""} · on Silt’s on-chain order book` : error ? "Markets are unavailable right now." : "Loading markets…"} />
			{moved.length ? <div className="mb-3"><Strip rows={[...gainers, ...losers]} /></div> : null}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1600px]:grid-cols-[minmax(0,1fr)_20rem]">
				<Panel>
					<div className="mb-1 flex flex-wrap items-center justify-between gap-3">
						<Tabs label="Filter markets" value={filter} onChange={setFilter} options={[["all", "All"], ["fav", "★ Starred"], ["new", "New"]]} />
						<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subnets" aria-label="Search markets" className={cn(inputCls, "w-64 max-w-full")} />
					</div>
					<p className="text-foreground/60 mb-3 text-xs">{filter === "new" ? "New: subnets registered in the last 7 days." : filter === "fav" ? "Starred: the pairs you marked with ☆ (kept on this device)." : "All: every subnet’s SILT pair."}</p>
					{!loaded && error ? <ErrorBox>Couldn’t read the markets from the chain. Reload to try again.</ErrorBox> : !loaded ? <Skeleton rows={16} rowClass="h-[4rem]" /> : (
						<DataTable
							rows={rows}
							rowKey={(m: any) => String(m.netuid)}
							empty={filter === "fav" ? "No starred pairs yet: tap ☆ on a market." : filter === "new" ? "No subnet registered in the last 7 days." : q ? `No market matches “${q}”.` : "No subnets yet."}
							defaultSort={{ key: "volume", dir: -1 }}
							onRowClick={(m: any) => nav({ to: "/subnets/$netuid", params: { netuid: String(m.netuid) } })}
							columns={[
								{ key: "fav", label: <span className="sr-only">Star</span>, hideOnPhone: true, cell: (m: any) => (
									<button type="button" aria-pressed={favs.has(m.netuid)} aria-label={"Star " + subnetName(m)} className="text-lg" onClick={(e) => { e.stopPropagation(); toggle(m.netuid) }}>{favs.has(m.netuid) ? "★" : "☆"}</button>
								) },
								{ key: "pair", label: "Pair", sort: (m: any) => m.netuid, cell: (m: any) => (
									<span className="flex items-center gap-1">
										<button type="button" aria-pressed={favs.has(m.netuid)} aria-label={"Star " + subnetName(m)} className="-ml-3 grid h-11 w-11 shrink-0 place-items-center text-lg md:hidden" onClick={(e) => { e.stopPropagation(); toggle(m.netuid) }}>{favs.has(m.netuid) ? "★" : "☆"}</button>
										<span className="flex flex-col">
											<span><span aria-hidden>{m.glyph || "·"}</span> <b>{subnetName(m)}</b><span className="text-foreground/60"> / SILT</span></span>
											{(m.ticker ? (m.name ? m.name + " (SN" + m.netuid + ")" : "SN" + m.netuid) : m.name) ? <span className="text-foreground/60 max-w-[8rem] truncate text-xs md:max-w-[12rem]">{m.ticker ? (m.name ? m.name + " (SN" + m.netuid + ")" : "SN" + m.netuid) : m.name}</span> : null}
										</span>
									</span>
								) },
								{ key: "last", label: "Price (SILT)", num: true, sort: (m: any) => (m.last ? priceValue(m.last) : null), cell: (m: any) => (m.last ? <span className="flex flex-col items-end">{price(m.last)}{m.volume24h ? <span className="text-foreground/60 text-xs md:hidden">Vol {compact(m.volume24h)} SILT</span> : null}</span> : "—") },
								{ key: "change", label: "24 h", num: true, sort: (m: any) => m.change24h ?? null, cell: (m: any) => <Change x={m.change24h} /> },
								{ key: "spark", label: "7 d trend", hideOnPhone: true, cell: (m: any) => <Trend netuid={m.netuid} /> },
								{ key: "spread", label: "Spread", num: true, hideOnPhone: true, sort: (m: any) => m.spread ?? null, cell: (m: any) => <span className="pl-6">{m.spread === null || m.spread === undefined ? "—" : (m.spread * 100).toFixed(2) + "%"}</span> },
								{ key: "depth", label: <Tip label="Depth ±2% bid / ask (SILT)" text="How much SILT is waiting to buy (bid) and to sell (ask) within 2% of the middle price. More depth means bigger orders move the price less." />, num: true, hideOnPhone: true, cell: (m: any) => (m.depth && (m.depth.bid || m.depth.ask) ? `${compact(m.depth.bid)} / ${compact(m.depth.ask)}` : <span className="text-foreground/50 text-xs">none within 2%</span>) },
								{ key: "volume", label: "Volume 24 h (SILT)", num: true, hideOnPhone: true, sort: (m: any) => (m.volume24h === null ? null : Number(m.volume24h)), cell: (m: any) => (m.volume24h === null ? "—" : compact(m.volume24h)) },
								{ key: "cap", label: "Market cap (SILT)", num: true, hideOnPhone: true, sort: (m: any) => (m.cap === null ? null : Number(m.cap)), cell: (m: any) => (m.cap === null ? "—" : compact(m.cap)) },
							]}
						/>
					)}
					{loaded && !markets.length ? <Empty>No markets yet.</Empty> : null}
				</Panel>
				<div className="hidden gap-4 min-[1600px]:grid">
					{gainers.length ? <Movers title="Top gainers" rows={gainers} /> : null}
					{losers.length ? <Movers title="Top losers" rows={losers} /> : null}
				</div>
			</div>
			<p className="text-foreground/60 mt-3 text-sm">Market cap = subnet tokens in circulation × last price. Prices update every block; “—” means the pair has never traded.</p>
		</section>
	)
}
