import { Link, useNavigate } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { AccountLink, Avatar, DataTable, ErrorBox, inputCls, NoSubnets, PageHead, ReadNote, Skeleton, Stat, Panel } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, duration, spanWords, subnetName } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

/** The technical list of subnets: who owns each, when it was registered, what it is. Prices and trading are on the Trade page. */
export const MarketsPage = () => {
	const { source, head } = useSilt()
	const nav = useNavigate()
	const subnets = useRead<any[]>(source ? () => source.subnets() : null, [source], { every: 30_000 })
	const reg = useRead<any>(source?.registration ? () => source.registration() : null, [source], { every: 60_000 })
	const next: number | null = reg.data?.schedule?.nextAllowed ?? (reg.data?.schedule?.lastBlock && reg.data?.schedule?.spacing ? reg.data.schedule.lastBlock + reg.data.schedule.spacing : null)
	const [q, setQ] = useState("")
	const rows = useMemo(() => {
		const t = q.trim().toLowerCase().replace(/^sn\s*/, "")
		return (subnets.data ?? []).filter((m: any) => !t || String(m.netuid) === t || [m.ticker, m.name].some((x) => x && String(x).toLowerCase().includes(t)))
	}, [subnets.data, q])
	const loaded = !!subnets.data
	const best = head?.best ?? 0
	return (
		<section className="py-4">
			<PageHead title="Subnets" action={<Link to="/subnets/register" className="bg-primary text-primary-foreground rounded-full px-6 py-3 text-base font-bold">Register a subnet</Link>} sub={loaded ? `${subnets.data!.length} subnets · every subnet is permanent. Prices and trading are on the Trade page.` : subnets.error ? "Couldn’t read the list of subnets just now." : "Loading subnets…"} />
			<dl className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
				<Stat label="Subnets" value={loaded ? String(subnets.data!.length) : subnets.error ? "—" : undefined} />
				<Stat
					label="Cost to register a subnet"
					tip="Registering a subnet burns this much SILT. Nothing is locked and nothing is refunded."
					value={reg.data?.burn !== undefined ? amount(reg.data.burn, { dp: 2 }) + " SILT" : reg.error ? "—" : undefined}
					note={next && next > best ? `Next registration possible ${(next - best) * 3000 < 60_000 ? "within a minute" : "in about " + duration((next - best) * 3000)}.` : null}
				/>
			</dl>
			<ReadNote read={subnets} className="mb-3" />
			<Panel>
				{loaded && !subnets.data!.length ? <NoSubnets /> : <>
				<div className="mb-3 flex justify-end">
					<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subnets" aria-label="Search subnets" className={cn(inputCls, "w-64 max-w-full")} />
				</div>
				{!loaded && subnets.error ? <ErrorBox onRetry={subnets.retry}>Couldn’t read the subnets from the chain after several tries.</ErrorBox> : !loaded ? <Skeleton rows={12} rowClass="h-[4rem]" /> : (
					<DataTable
						rows={rows}
						rowKey={(m: any) => String(m.netuid)}
						empty={q ? `No subnet matches “${q}”.` : "No subnets yet."}
						defaultSort={{ key: "id", dir: 1 }}
						onRowClick={(m: any) => nav({ to: "/subnets/$netuid", params: { netuid: String(m.netuid) } })}
						columns={[
							{ key: "id", label: "Subnet", sticky: true, sort: (m: any) => m.netuid, cell: (m: any) => (
								<span className="flex min-w-0 items-center gap-2.5"><Avatar glyph={m.glyph} name={m.ticker || m.name} netuid={m.netuid} /><span className="flex min-w-0 flex-col"><b className="truncate">{subnetName(m)}</b><span className="text-foreground/60 truncate text-sm">{m.ticker ? (m.name ? m.name + " (SN" + m.netuid + ")" : "SN" + m.netuid) : m.name}</span></span></span>
							) },
							{ key: "owner", label: "Owner", cell: (m: any) => (m.owner ? <AccountLink address={m.owner} /> : "—") },
							{ key: "reg", label: "Registered", num: true, sort: (m: any) => m.registeredAt ?? null, cell: (m: any) => (m.registeredAt ? (best >= m.registeredAt ? spanWords((best - m.registeredAt) * 3000) + " ago" : "block " + m.registeredAt.toLocaleString("en-US")) : "with the chain") },
							{ key: "about", label: "Description", cell: (m: any) => <span className="text-foreground/70 block max-w-[28rem] truncate">{(m.about ?? "").replace(/\s*\((?:W\d+|test|testing)[^)]*\)/gi, "").trim() || "—"}</span> },
							{ key: "trade", label: <span className="sr-only">Trade</span>, cell: (m: any) => <Link to="/trade/$netuid" params={{ netuid: String(m.netuid) }} onClick={(e) => e.stopPropagation()} className="text-foreground/60 hover:text-foreground whitespace-nowrap text-sm underline-offset-4 hover:underline">Trade</Link> },
						]}
					/>
				)}
				</>}
			</Panel>
			{loaded && !subnets.data!.length ? null : <p className="text-foreground/70 mt-3 text-base">Open a subnet for its settings, registration cost, emission split, validators and miners.</p>}
		</section>
	)
}
