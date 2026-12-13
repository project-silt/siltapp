import { useEffect, useMemo, useState } from "react"
import { ExplorerTabs } from "@/components/silt/ExplorerTabs"
import { PageHead, Panel, Skeleton, Stat, Tabs, Tip } from "@/components/silt/ui"
import { amount } from "@/lib/format"
import { cv } from "@/palette"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { inputCls } from "@/components/silt/ui"

const G = 1_000_000_000
type Pt = { x: string; y: number; tip: string }
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]
const day = (d: number) => { const t = new Date(d * 86_400_000); return `${MON[t.getUTCMonth()]} ${t.getUTCDate()}` }
const short = (v: number) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + "M" : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(v >= 1e5 ? 0 : 1) + "k" : String(Math.round(v * 100) / 100))

/** A line or bar chart; hover a point for its value. */
const Chart = ({ points, bars, fmt = short }: { points: Pt[]; bars?: boolean; fmt?: (v: number) => string }) => {
	const [hover, setHover] = useState<number | null>(null)
	if (points.length < 2) return <p className="text-foreground/60 py-8 text-center text-sm">Not enough history yet. The chart fills in as the indexer records the chain.</p>
	const W = 600, H = 180
	const ys = points.map((p) => p.y), lo = 0, hi = Math.max(...ys), span = hi - lo || 1
	const bw = W / Math.max(points.length, 12)
	const sx = (i: number) => (bars ? i * bw + bw / 2 : (i / (points.length - 1)) * W)
	const sy = (y: number) => H - 8 - ((y - lo) / span) * (H - 16)
	const d = points.map((p, i) => (i ? "L" : "M") + sx(i).toFixed(1) + " " + sy(p.y).toFixed(1)).join(" ")
	return (
		<div>
			{bars && points.length < 7 ? <p className="text-foreground/60 mb-1 text-xs">Only {points.length} days of history so far.</p> : null}
			<div className="flex gap-2">
				<div className="text-foreground/60 flex flex-col justify-between py-1 text-xs tabular-nums"><span>{fmt(hi)}</span><span>{fmt(lo)}</span></div>
				<svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" className="h-44 min-w-0 flex-1" onMouseLeave={() => setHover(null)}>
					{bars ? points.map((p, i) => <rect key={i} x={i * bw + bw * 0.12} y={sy(p.y)} width={bw * 0.76} height={H - 8 - sy(p.y)} fill={cv("primary")} opacity={hover === i ? 1 : 0.85} onMouseEnter={() => setHover(i)} />)
						: <><path d={d + ` L${W} ${H} L0 ${H} Z`} fill={cv("primary")} opacity=".2" /><path d={d} fill="none" stroke={cv("primary")} strokeWidth="2" vectorEffect="non-scaling-stroke" />
							{points.map((_, i) => <rect key={i} x={sx(i) - W / points.length / 2} y={0} width={W / points.length} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />)}</>}
				</svg>
			</div>
						{bars ? <div className="text-foreground/60 mt-1 flex pl-10 text-xs">{points.map((p, i) => <span key={i} className="text-center" style={{ width: `${(100 * bw) / W}%` }}>{p.x}</span>)}</div> : <div className="text-foreground/60 mt-1 flex justify-between pl-10 text-xs"><span>{points[0]!.x}</span><span>{points.at(-1)!.x}</span></div>}
			<p className="text-foreground/80 mt-1 h-5 text-sm" aria-live="polite">{hover !== null ? points[hover]!.tip : ""}</p>
		</div>
	)
}

export const NetworkPage = () => {
	const { source } = useSilt()
	const [issuance, setIssuance] = useState<bigint | null | undefined>(undefined)
	const [staking, setStaking] = useState<any | null | undefined>(undefined)
	const [series, setSeries] = useState<any | null | undefined>(undefined)
	useEffect(() => {
		if (!source) return
		source.totalIssuance?.().then(setIssuance, () => setIssuance(null))
		source.staking?.().then(setStaking, () => setStaking(null))
		source.networkSeries?.(90).then(setSeries, () => setSeries(null))
	}, [source])
	const perYear = staking ? Number(staking.rewardPerDay) * 365 : null
	const apr = (staked: bigint | number) => (staked && perYear ? perYear / Number(staked) : null)
	const nowApr = staking ? apr(staking.totalStaked) : null
	const days: any[] = series?.days ?? []
	const snaps: any[] = series?.snapshots ?? []
	const perDay = useMemo(() => {
		const daily = new Map<number, any>()
		for (const s of snaps) daily.set(Math.floor(s.time / 86_400_000), s)
		let a: [number, any, string?][] = [...daily.entries()].sort((x, y) => x[0] - y[0])
		const hh = (t: number) => { const d = new Date(t); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()} ${d.toISOString().slice(11, 16)} UTC` }
		if (a.length < 2 && snaps.length >= 2) a = snaps.map((s) => [s.time, s, hh(s.time)])
		return a
	}, [snaps])
	const enough = snaps.length >= 2 && Math.max(...snaps.map((s) => s.time)) - Math.min(...snaps.map((s) => s.time)) >= 2 * 86_400_000 // three days of span, not three points
	const lab = (d: number, l?: string) => l ?? day(d)
	const loading = series === undefined
	const panel = (title: string, note: string, body: React.ReactNode) => <Panel title={title}><p className="text-foreground/60 mb-2 text-sm">{note}</p>{loading ? <Skeleton rows={3} /> : body}</Panel>
	return (
		<section className="py-4">
			<PageHead title="Network" sub="How Silt is growing: supply, staking, and how busy it is." />
			<ExplorerTabs current="/network" />
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="SILT issued" tip="All the SILT that exists." value={issuance === undefined ? undefined : issuance === null ? "—" : <>{amount(issuance, { dp: 2, min: 2 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></>} />
				<Stat label="Total staked" tip="SILT that people have locked behind validators to help run the network and earn rewards." value={staking ? <>{amount(staking.totalStaked, { dp: 2, min: 2 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></> : staking === null ? "—" : undefined} note={issuance && staking ? ((Number(staking.totalStaked) / Number(issuance)) * 100).toFixed(1) + "% of supply" : null} />
				<Stat label="Staking return" tip="A year's rewards if the current daily reward stayed the same, divided by everything staked, before a validator's commission." value={staking === undefined ? undefined : nowApr === null || nowApr > 10 ? "—" : (nowApr * 100).toLocaleString("en-US", { maximumFractionDigits: 0 }) + "%"}  note={nowApr !== null && nowApr > 10 ? "Not meaningful while little SILT is staked." : null} />
				<Stat label="Validators" tip="Validators making blocks right now." value={staking ? String(staking.validators.filter((v: any) => v.active).length) : staking === null ? "—" : undefined} note="active" />
			</dl>
			{series === null ? <p className="bg-warn/10 text-warn mb-4 rounded-lg px-3 py-2 text-sm">History comes from the indexer, which isn’t answering right now. The figures above are read from the chain.</p> : null}
			{!loading && series !== null && !enough ? <p className="text-foreground/60 mb-4 text-sm">Charts appear once there are a few days of history. Until then, the figures above are the current numbers.</p> : null}
			<div className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2", !loading && series !== null && !enough && "hidden")}>
				{panel("Supply", "SILT issued, end of each day.", <Chart points={perDay.map(([d, s, l]) => ({ x: lab(d, l), y: Number(s.issuance) / G, tip: `${lab(d, l)}: ${amount(s.issuance, { dp: 0 })} SILT` }))} />)}
				{panel("Total staked", "SILT staked with validators, end of each day.", <Chart points={perDay.map(([d, s, l]) => ({ x: lab(d, l), y: Number(s.staked) / G, tip: `${lab(d, l)}: ${amount(s.staked, { dp: 0 })} SILT` }))} />)}
				{nowApr !== null && nowApr > 10 ? null : panel("Staking return", "Yearly return before commission. It falls as more SILT is staked. Very high while little is staked.", <Chart fmt={(v) => short(v) + "%"} points={perDay.filter(([, s]) => s.staked > 0n).map(([d, s, l]) => ({ x: lab(d, l), y: (apr(s.staked) ?? 0) * 100, tip: `${lab(d, l)}: ${((apr(s.staked) ?? 0) * 100).toFixed(2)}%` }))} />)}
				{panel("Transactions a day", "Signed transactions in each UTC day (today is partial).", <Chart bars fmt={(v) => Math.round(v).toLocaleString("en-US")} points={days.map((d) => ({ x: day(d.day), y: d.txs, tip: `${day(d.day)}: ${d.txs.toLocaleString("en-US")} transactions` }))} />)}
				{panel("Active accounts a day", "Different accounts that signed a transaction in each UTC day.", <Chart bars fmt={(v) => Math.round(v).toLocaleString("en-US")} points={days.map((d) => ({ x: day(d.day), y: d.active, tip: `${day(d.day)}: ${d.active.toLocaleString("en-US")} accounts` }))} />)}
				{nowApr !== null && nowApr > 10 ? null : <Calculator nowApr={nowApr} />}
			</div>
		</section>
	)
}

const Calculator = ({ nowApr }: { nowApr: number | null }) => {
	const [amt, setAmt] = useState("1000")
	const [comm, setComm] = useState("10")
	const [months, setMonths] = useState(12)
	const [compound, setCompound] = useState(true)
	const a = Number(amt), c = Math.min(100, Math.max(0, Number(comm) || 0))
	const fmt = (v: number) => (v > 1e12 ? "more than 1,000,000,000,000" : v.toLocaleString("en-US", { maximumFractionDigits: 2 }))
	let body: React.ReactNode
	if (nowApr !== null && nowApr > 10) body = <p className="text-foreground/60 text-sm">— Not meaningful while so little SILT is staked.</p>
	else if (!(a > 0) || nowApr === null) body = <p className="text-foreground/60 text-sm">{nowApr === null ? "The staking return isn’t available right now." : "Enter an amount to stake."}</p>
	else {
		const r = nowApr * (1 - c / 100), t = months / 12
		const end = compound ? a * Math.pow(1 + r / 365, 365 * t) : a * (1 + r * t)
		body = (
			<dl className="text-sm">
				<div className="flex justify-between py-1.5"><dt className="text-foreground/60">Your yearly return</dt><dd className="font-bold">{(r * 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</dd></div>
				<div className="flex justify-between py-1.5"><dt className="text-foreground/60">Earned a day, at first</dt><dd>{fmt((a * r) / 365)} SILT</dd></div>
				<div className="flex justify-between py-1.5"><dt className="text-foreground/60">After {months} month{months === 1 ? "" : "s"}</dt><dd><b>{fmt(end)} SILT</b>{end > 1e12 ? "" : ` (+${fmt(end - a)})`}</dd></div>
			</dl>
		)
	}
	const silly = nowApr !== null && nowApr > 10
	return (
		<Panel title="Staking calculator">
			{silly ? <p className="bg-warn/10 text-warn mb-3 rounded-lg px-3 py-2 text-sm">Very little SILT is staked right now, so today’s return is huge. It falls quickly as more is staked, so don’t read these figures as a forecast.</p> : null}
			<p className="text-foreground/60 mb-3 text-sm">An estimate from today’s return. It is not a promise.</p>
			<div className="mb-3 flex min-w-0 flex-wrap items-start gap-4">
				<label className="block text-sm"><span className="text-foreground/60 text-xs"><Tip label="SILT to stake" text="How much SILT you would stake." /></span><input type="number" min="0" step="any" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="SILT to stake" className={cn(inputCls, "mt-1 block w-40")} /></label>
				<label className="block text-sm"><span className="text-foreground/60 text-xs"><Tip label="Validator commission (%)" text="The share of rewards a validator keeps before paying its stakers." /></span><input type="number" min="0" max="100" step="any" inputMode="decimal" value={comm} onChange={(e) => setComm(e.target.value)} aria-label="Validator commission, percent" className={cn(inputCls, "mt-1 block w-32")} /></label>
				<div><span className="text-foreground/60 mb-1 block text-xs">For how long</span><Tabs label="Duration" value={String(months)} onChange={(v) => setMonths(Number(v))} options={[["1", "1 month"], ["6", "6 months"], ["12", "1 year"], ["36", "3 years"]]} /></div>
				<div><span className="text-foreground/60 mb-1 block text-xs">Rewards</span><Tabs label="Compounding" value={compound ? "yes" : "no"} onChange={(v) => setCompound(v === "yes")} options={[["yes", "Restaked daily"], ["no", "Paid out"]]} /></div>
			</div>
			{body}
		</Panel>
	)
}
