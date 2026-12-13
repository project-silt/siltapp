import { Link, useNavigate } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { Change, changeOver, Sparkline, useSpark } from "@/components/silt/Spark"
import { AccountLink, DataTable, inputCls, Skeleton, ErrorBox, PageHead, Panel, Stat, Tip, WithTip } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, compact, price, priceValue, siltFor, subnetName } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

const SubnetCell = ({ s }: { s: any }) => (
	<Link to="/subnets/$netuid" params={{ netuid: String(s.netuid) }} className="flex items-center gap-3 hover:underline">
		<span aria-hidden className="bg-foreground/10 grid h-8 w-8 shrink-0 place-items-center rounded-full">
			{s.glyph || "·"}
		</span>
		<span className="flex min-w-0 max-w-[22rem] items-baseline gap-1.5 whitespace-nowrap">
			<b>{s.ticker ?? s.name ?? subnetName(s)}</b>
			<span className="text-foreground/60 min-w-0 truncate text-xs" title={!s.registeredAt && !s.ticker ? "Created with the chain rather than registered. It has no ticker and no market yet." : undefined}>{s.ticker ? (s.name ? s.name + " (SN" + s.netuid + ")" : "SN" + s.netuid) : s.name ? "SN" + s.netuid : "SN" + s.netuid + (!s.registeredAt ? " · no market yet" : "")}</span>
		</span>
	</Link>
)

const Trend = ({ netuid }: { netuid: number }) => {
	const pts = useSpark(netuid)
	return pts ? <Sparkline points={pts} /> : <span className="text-foreground/40">{pts === null ? "" : "…"}</span>
}
const SpanChange = ({ netuid, hours }: { netuid: number; hours: number }) => <Change x={changeOver(useSpark(netuid), hours)} />

export const SubnetsPage = () => {
	const { source, markets, head } = useSilt()
	const nav = useNavigate()
	const [q, setQ] = useState("")
	const subnets = useRead<any[]>(source ? () => source.subnets() : null, [source])
	const costs = useRead<Map<number, any>>(source?.neuronCosts ? () => source.neuronCosts() : null, [source])
	const reg = useRead<any>(source?.registration ? () => source.registration() : null, [source])
	const next: number | null = reg.data?.schedule?.nextAllowed ?? (reg.data?.schedule?.lastBlock && reg.data?.schedule?.spacing ? reg.data.schedule.lastBlock + reg.data.schedule.spacing : null)
	const marketOf = (n: number) => markets.find((m: any) => m.netuid === n) ?? null

	const rows = useMemo(() => {
		const t = q.trim().toLowerCase().replace(/^sn\s*/, "")
		return (subnets.data ?? []).filter((s) => !t || String(s.netuid) === t || [s.ticker, s.name].some((x) => x && String(x).toLowerCase().includes(t)))
	}, [subnets.data, q])

	return (
		<section className="py-4">
			<PageHead
				title="Subnets"
				sub="Every subnet is permanent. Registration burns SILT."
				right={<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subnets" aria-label="Search subnets" className={cn(inputCls, "w-72 max-w-full")} />}
			/>
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="Subnets" value={subnets.data ? String(subnets.data.length) : "…"} />
				<Stat
					label="Cost to register a subnet"
					tip="Registering a subnet burns this much SILT. Nothing is locked and nothing is refunded."
					value={reg.data?.burn !== undefined ? amount(reg.data.burn, { dp: 2 }) + " SILT" : reg.error ? "—" : "…"}
					note={<span className="text-foreground/60 text-xs">{next && next > (head?.best ?? 0) ? `Next registration possible from block #${next.toLocaleString("en-US")}. ` : ""}<Link to="/subnets/register" className="underline">Register a subnet</Link></span>}
				/>
			</dl>
			{subnets.error ? <ErrorBox>Couldn’t read the subnets from the chain. Reload to try again.</ErrorBox> : null}
			<Panel>
				{subnets.loading || (!subnets.data && !subnets.error) ? (
					<Skeleton rows={10} />
				) : (
					<DataTable
						rows={rows}
						rowKey={(s: any) => String(s.netuid)}
						empty={subnets.data?.length ? "No subnet matches." : subnets.error ? "Couldn’t load subnets." : "No subnets yet."}
						defaultSort={{ key: "netuid", dir: 1 }}
						onRowClick={(s: any) => nav({ to: "/subnets/$netuid", params: { netuid: String(s.netuid) } })}
						columns={[
							{ key: "netuid", label: "Subnet", sort: (s: any) => s.netuid, cell: (s: any) => <SubnetCell s={s} /> },
							{ key: "owner", label: "Owner", hideOnPhone: true, cell: (s: any) => (s.owner ? <AccountLink address={s.owner} /> : "—") },
							{ key: "price", label: "Price (SILT)", num: true, sort: (s: any) => (s.last ? priceValue(s.last) : null), cell: (s: any) => (s.last ? price(s.last) : "—") },
							{ key: "h1", label: "1 h %", num: true, hideOnPhone: true, wide: true, cell: (s: any) => <SpanChange netuid={s.netuid} hours={1} /> },
							{ key: "d1", label: "24 h %", num: true, sort: (s: any) => marketOf(s.netuid)?.change24h ?? null, cell: (s: any) => <Change x={marketOf(s.netuid)?.change24h} /> },
							{ key: "d7", label: "7 d %", num: true, hideOnPhone: true, wide: true, cell: (s: any) => <SpanChange netuid={s.netuid} hours={24 * 7} /> },
							{ key: "spark", label: "7 d trend", hideOnPhone: true, cell: (s: any) => <Trend netuid={s.netuid} /> },
							{ key: "vol", label: "24 h volume (SILT)", num: true, hideOnPhone: true, sort: (s: any) => { const v = marketOf(s.netuid)?.volume24h; return v === null || v === undefined ? null : Number(v) }, cell: (s: any) => { const v = marketOf(s.netuid)?.volume24h; return v === null || v === undefined ? "—" : compact(v) } },
							{ key: "cap", label: "Market cap (SILT)", num: true, hideOnPhone: true, sort: (s: any) => (s.last ? Number(siltFor(s.supply, s.last)) : null), cell: (s: any) => (s.last ? compact(siltFor(s.supply, s.last)) : "—") },
							{
								key: "reg",
								label: <Tip label="Miner reg. cost (SILT)" text="What it costs to register a miner or a validator on this subnet (not the cost of a new subnet). Both pay the same burn, which doubles a little with each registration and halves over time." />,
								num: true,
								hideOnPhone: true,
								sort: (s: any) => (costs.data?.get(s.netuid) ? Number(costs.data.get(s.netuid).burn) : null),
								cell: (s: any) => { const c = costs.data?.get(s.netuid); return !c ? (costs.loading ? "…" : "—") : c.open ? amount(c.burn, { dp: 4 }) : <WithTip text="Registration on this subnet is closed."><span className="text-foreground/60">closed</span></WithTip> },
							},
							{ key: "em", label: <Tip label="Emission / day (subnet token)" text="New subnet tokens this subnet mints a day, shared by its miners, validators and owner. These are subnet tokens, not SILT." />, num: true, hideOnPhone: true, sort: (s: any) => (s.emissionPerDay === null ? null : Number(s.emissionPerDay)), cell: (s: any) => (s.emissionPerDay === null ? "—" : compact(s.emissionPerDay)) },
						]}
					/>
				)}
			</Panel>
		</section>
	)
}
