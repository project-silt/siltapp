import { Link, useNavigate } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { Change, changeOver, Sparkline, useSpark } from "@/components/silt/Spark"
import { AccountLink, Avatar, DataTable, Empty, ErrorBox, inputCls, PageHead, Panel, Skeleton, Stat, Tabs, Tip } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, compact, duration, price, priceValue, siltFor, subnetName } from "@/lib/format"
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
		<Link key={(copy ? "c" : "o") + m.netuid} to="/subnets/$netuid" params={{ netuid: String(m.netuid) }} tabIndex={copy ? -1 : undefined} className="bg-card border-foreground/10 hover:border-foreground/40 flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full border py-2 pl-2 pr-4 text-base">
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
	const { markets: marketList, source, error, head } = useSilt()
	const nav = useNavigate()
	// Markets and subnets are one list: every subnet, with its market's numbers beside the owner and registration details.
	const subnets = useRead<any[]>(source ? () => source.subnets() : null, [source])
	const reg = useRead<any>(source?.registration ? () => source.registration() : null, [source])
	const next: number | null = reg.data?.schedule?.nextAllowed ?? (reg.data?.schedule?.lastBlock && reg.data?.schedule?.spacing ? reg.data.schedule.lastBlock + reg.data.schedule.spacing : null)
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
			<PageHead title="Markets" action={<Link to="/subnets/register" className="bg-primary text-primary-foreground rounded-full px-6 py-3 text-base font-bold">Register a subnet</Link>} sub={loaded ? `${markets.length} subnets, each with its own market${indexed ? ` · ${compact(vol)} SILT volume 24 h · ${traded.reduce((s: number, m: any) => s + (m.trades24h ?? 0), 0).toLocaleString("en-US")} trades` : ""} · every subnet is permanent` : error ? "Markets are unavailable right now." : "Loading markets…"} />
			<dl className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
				<Stat label="Subnets" value={loaded ? String(markets.length) : error ? "—" : undefined} />
				<Stat
					label="Cost to register a subnet"
					tip="Registering a subnet burns this much SILT. Nothing is locked and nothing is refunded."
					value={reg.data?.burn !== undefined ? amount(reg.data.burn, { dp: 2 }) + " SILT" : reg.error ? "—" : undefined}
					note={next && next > (head?.best ?? 0) ? `Next registration possible ${(next - (head?.best ?? 0)) * 3000 < 60_000 ? "within a minute" : "in about " + duration((next - (head?.best ?? 0)) * 3000)}.` : null}
				/>
			</dl>
			{traded.length ? <Ticker rows={[...traded].sort((a: any, b: any) => Number(b.cap ?? 0) - Number(a.cap ?? 0))} /> : null}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1600px]:grid-cols-[minmax(0,1fr)_20rem]">
				<Panel>
					<div className="mb-1 flex flex-wrap items-center justify-between gap-3">
						<Tabs label="Filter markets" value={filter} onChange={setFilter} options={[["all", "All"], ["fav", "★ Starred"], ["new", "New"]]} />
						<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subnets" aria-label="Search markets" className={cn(inputCls, "w-64 max-w-full")} />
					</div>
					<p className="text-foreground/60 mb-3 text-sm">{filter === "new" ? "New: subnets registered in the last 7 days." : filter === "fav" ? "Starred: the pairs you marked with ☆ (kept on this device)." : "All: every subnet’s SILT pair."}</p>
					{!loaded && error ? <ErrorBox>Couldn’t read the markets from the chain. Reload to try again.</ErrorBox> : !loaded ? <Skeleton rows={16} rowClass="h-[4rem]" /> : (
						<DataTable
							rows={rows}
							rowKey={(m: any) => String(m.netuid)}
							empty={filter === "fav" ? "No starred pairs yet: tap ☆ on a market." : filter === "new" ? "No subnet registered in the last 7 days." : q ? `No market matches “${q}”.` : "No subnets yet."}
							defaultSort={{ key: "cap", dir: -1 }}
							onRowClick={(m: any) => nav({ to: "/subnets/$netuid", params: { netuid: String(m.netuid) } })}
							columns={[
								{ key: "fav", label: <span className="sr-only">Star</span>, hideOnPhone: true, cell: (m: any) => (
									<button type="button" aria-pressed={favs.has(m.netuid)} aria-label={"Star " + subnetName(m)} className="text-lg" onClick={(e) => { e.stopPropagation(); toggle(m.netuid) }}>{favs.has(m.netuid) ? "★" : "☆"}</button>
								) },
								{ key: "pair", label: "Pair", sort: (m: any) => m.netuid, cell: (m: any) => (
									<span className="flex items-center gap-1">
										<button type="button" aria-pressed={favs.has(m.netuid)} aria-label={"Star " + subnetName(m)} className="-ml-3 grid h-11 w-11 shrink-0 place-items-center text-lg md:hidden" onClick={(e) => { e.stopPropagation(); toggle(m.netuid) }}>{favs.has(m.netuid) ? "★" : "☆"}</button>
										<span className="flex flex-col">
											<span className="flex items-center gap-2.5"><Avatar glyph={m.glyph} name={m.ticker || m.name} netuid={m.netuid} /><b>{subnetName(m)}</b><span className="text-foreground/60"> / SILT</span></span>
											{(m.ticker ? (m.name ? m.name + " (SN" + m.netuid + ")" : "SN" + m.netuid) : m.name) ? <span className="text-foreground/60 max-w-[12rem] truncate text-sm md:max-w-[16rem]">{m.ticker ? (m.name ? m.name + " (SN" + m.netuid + ")" : "SN" + m.netuid) : m.name}</span> : null}
										</span>
									</span>
								) },
								{ key: "last", label: "Price (SILT)", num: true, sort: (m: any) => (m.last ? priceValue(m.last) : null), cell: (m: any) => (m.last ? <span className="flex flex-col items-end">{price(m.last)}{m.volume24h ? <span className="text-foreground/60 text-sm md:hidden">Vol {compact(m.volume24h)} SILT</span> : null}</span> : "—") },
								{ key: "change", label: "24 h", num: true, sort: (m: any) => m.change24h ?? null, cell: (m: any) => <Change x={m.change24h} /> },
								{ key: "spark", label: "7 d trend", hideOnPhone: true, cell: (m: any) => <Trend netuid={m.netuid} /> },
								{ key: "depth", label: <Tip label="Depth ±2% bid / ask (SILT)" text="How much SILT is waiting to buy (bid) and to sell (ask) within 2% of the middle price, and the gap between the best buy and sell prices (spread). More depth and a smaller spread mean bigger orders move the price less." />, num: true, hideOnPhone: true, sort: (m: any) => m.spread ?? null, cell: (m: any) => (m.depth && (m.depth.bid || m.depth.ask) ? <span className="flex flex-col items-end"><span>{compact(m.depth.bid)} / {compact(m.depth.ask)}</span>{m.spread === null || m.spread === undefined ? null : <span className="text-foreground/60 text-sm">spread {(m.spread * 100).toFixed(2)}%</span>}</span> : <span className="text-foreground/60 text-sm">none within 2%</span>) },
								{ key: "volume", label: "Volume 24 h (SILT)", num: true, hideOnPhone: true, sort: (m: any) => (m.volume24h === null ? null : Number(m.volume24h)), cell: (m: any) => (m.volume24h === null ? "—" : compact(m.volume24h)) },
								{ key: "owner", label: "Owner", hideOnPhone: true, cell: (m: any) => (m.owner ? <AccountLink address={m.owner} /> : "—") },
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
