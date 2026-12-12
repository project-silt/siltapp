import { useEffect, useState } from "react"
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
	const pct = v >= 1000 ? (v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : (v / 1000).toFixed(1) + "k") + "%" : v.toFixed(2) + "%"
	return <WithTip text={v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%" : undefined}><span className={cn("whitespace-nowrap tabular-nums", x > 0 ? "text-up" : x < 0 ? "text-down" : "text-foreground/60")}>{x > 0 ? "▲ " : x < 0 ? "▼ " : ""}{pct}</span></WithTip>
}
