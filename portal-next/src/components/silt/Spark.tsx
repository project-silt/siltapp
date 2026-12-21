import { useEffect, useRef, useState } from "react"
import { price } from "@/lib/format"
import { cv } from "@/palette"
import { useSilt } from "@/silt/SiltProvider"
import { WithTip } from "@/components/silt/ui"
import { cn } from "@/util/cn"

type Pt = [number, number]
// 7-day hourly closes per subnet, fetched four at a time and kept five minutes (shared by all rows).
const cache = new Map<number, { at: number; points: Pt[] | null }>()
const waiting = new Map<number, Set<() => void>>()
const queue: number[] = []
let busy = 0

function pump(source: any) {
	while (busy < 4 && queue.length) {
		const netuid = queue.shift()!
		busy++
		Promise.resolve(source.candles(netuid, 3600))
			.catch(() => null)
			.then((cs: any[] | null) => {
				cache.set(netuid, { at: Date.now(), points: cs ? cs.slice(-24 * 7).map((c) => [c.time, c.close] as Pt) : null })
				busy--
				waiting.get(netuid)?.forEach((f) => f())
				waiting.delete(netuid)
				pump(source)
			})
	}
}

/** The cached 7-day closes for a subnet: undefined while loading, null if unavailable. */
export function useSpark(netuid: number): Pt[] | null | undefined {
	const { source } = useSilt()
	const [, tick] = useState(0)
	useEffect(() => {
		if (!source?.candles) return
		const hit = cache.get(netuid)
		if (hit && Date.now() - hit.at < 300_000) return
		const set = waiting.get(netuid) ?? new Set()
		const again = () => tick((n) => n + 1)
		set.add(again)
		if (!waiting.has(netuid)) {
			waiting.set(netuid, set)
			queue.push(netuid)
			pump(source)
		}
		return () => void set.delete(again)
	}, [source, netuid])
	return cache.get(netuid)?.points
}

/** Change over the last `hours` from the hourly closes, or null. */
export const changeOver = (pts: Pt[] | null | undefined, hours: number) => {
	if (!pts || pts.length < 2) return null
	const last = pts[pts.length - 1]![1]
	const then = pts[Math.max(0, pts.length - 1 - hours)]![1]
	return then ? last / then - 1 : null
}

export function Sparkline({ points, width = 110, height = 30, className }: { points: Pt[]; width?: number; height?: number; className?: string }) {
	if (points.length < 2) return null
	const ys = points.map((p) => p[1])
	const lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1
	const x = (i: number) => (i / (points.length - 1)) * width
	const y = (v: number) => height - 2 - ((v - lo) / span) * (height - 4)
	const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(" ")
	const up = ys[ys.length - 1]! >= ys[0]!
	return (
		<svg role="img" aria-label={up ? "Price rose over the period" : "Price fell over the period"} viewBox={`0 0 ${width} ${height}`} width={width} height={height} className={cn(up ? "text-up" : "text-down", className)}>
			<path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
		</svg>
	)
}

export const Change = ({ x }: { x: number | null | undefined }) => {
	if (x === null || x === undefined || Number.isNaN(x)) return <span className="text-foreground/50">—</span>
	const v = Math.abs(x) * 100
	const pct = v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%"
	return <WithTip text={undefined}><span className={cn("whitespace-nowrap tabular-nums", x > 0 ? "text-up" : x < 0 ? "text-down" : "text-foreground/60")}>{x > 0 ? "▲ " : x < 0 ? "▼ " : ""}{pct}</span></WithTip>
}

/** A price chart with axes: price up the side, dates along the bottom, the full width of its card. */
export function PriceChart({ points, height = 220 }: { points: Pt[]; height?: number }) {
	const ref = useRef<HTMLDivElement>(null)
	const [w, setW] = useState(560)
	useEffect(() => {
		const el = ref.current
		if (!el) return
		const ro = new ResizeObserver(() => setW(Math.max(240, Math.round(el.clientWidth))))
		ro.observe(el); setW(Math.max(240, Math.round(el.clientWidth)))
		return () => ro.disconnect()
	}, [])
	const [hover, setHover] = useState<number | null>(null)
	if (points.length < 2) return null
	const L = 58, R = 10, T = 10, B = 26
	const ys = points.map((p) => p[1]), lo0 = Math.min(...ys), hi0 = Math.max(...ys)
	const pad = (hi0 - lo0 || hi0 * 0.02 || 1) * 0.08, lo = Math.max(0, lo0 - pad), hi = hi0 + pad
	const t0 = points[0]![0], t1 = points[points.length - 1]![0]
	const x = (t: number) => L + ((t - t0) / (t1 - t0 || 1)) * (w - L - R)
	const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (height - T - B)
	const d = points.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(" ")
	const up = ys[ys.length - 1]! >= ys[0]!
	const fmt = (v: number) => price({ n: Math.round(v * 1e9), d: 1e9 })
	const yTicks = [0, 1, 2, 3].map((i) => lo + ((hi - lo) * i) / 3)
	const span = (t1 - t0) / 86400
	// a short range needs the time of day on its labels, or neighbouring labels repeat the same date
	const date = (t: number) => {
		const d = new Date(t * 1000)
		const day = d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
		return span < 4 ? `${day} ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}` : day
	}
	const nx = Math.max(2, Math.min(4, Math.floor((w - L - R) / 120))) // as many labels as fit without touching
	const xTicks = Array.from({ length: nx }, (_, i) => t0 + ((t1 - t0) * i) / (nx - 1))
	const h = hover === null ? null : points[hover]!
	return (
		<div ref={ref} className="relative w-full min-w-0 overflow-hidden">
			<svg role="img" aria-label={up ? "Price rose over the period" : "Price fell over the period"} viewBox={`0 0 ${w} ${height}`} width={w} height={height} className={cn("block max-w-full", up ? "text-up" : "text-down")}
				onMouseLeave={() => setHover(null)}
				onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const t = t0 + ((e.clientX - r.left - L) / (w - L - R)) * (t1 - t0); let best = 0; points.forEach((p, i) => { if (Math.abs(p[0] - t) < Math.abs(points[best]![0] - t)) best = i }); setHover(best) }}>
				{yTicks.map((v, i) => <g key={i}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke={cv("foreground", 0.1)} /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="13" fill={cv("mutedForeground")}>{fmt(v)}</text></g>)}
				{xTicks.map((t, i) => <text key={i} x={x(t)} y={height - 6} textAnchor={i === 0 ? "start" : i === nx - 1 ? "end" : "middle"} fontSize="13" fill={cv("mutedForeground")}>{date(t)}</text>)}
				<path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
				{h ? <g><line x1={x(h[0])} x2={x(h[0])} y1={T} y2={height - B} stroke={cv("foreground", 0.3)} /><circle cx={x(h[0])} cy={y(h[1])} r="4" fill="currentColor" /></g> : null}
			</svg>
			{h ? <div className="bg-tooltip text-tooltip-foreground pointer-events-none absolute top-0 rounded px-2 py-1 text-xs tabular-nums" style={{ left: Math.min(Math.max(x(h[0]) - 60, 0), w - 140) }}>{fmt(h[1])} SILT · {new Date(h[0] * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", timeZone: "UTC" })} UTC</div> : null}
		</div>
	)
}
