import { useMemo, useState } from "react"
import { PriceChart } from "@/components/silt/Spark"
import { Empty, Tabs } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"

/** The market's price line with its 1 d / 7 d / 30 d range, from the hourly candles. Shared by the Swap page and each market's page. */
export const MarketChart = ({ netuid, last, height = 220, defaultRange = 24 * 7 }: { netuid: number; last?: unknown; height?: number; defaultRange?: number }) => {
	const { source } = useSilt()
	const [range, setRange] = useState(defaultRange)
	const candles = useRead<any[]>(source?.candles ? () => source.candles(netuid, 3600) : null, [source, netuid], { every: 60_000 })
	const pts = useMemo(() => (candles.data ?? []).slice(-range).map((c) => [c.time, c.close] as [number, number]), [candles.data, range])
	return (
		<div>
			<div className="mb-3 flex justify-end"><Tabs label="Chart range" value={String(range)} onChange={(v) => setRange(Number(v))} options={[["24", "1 d"], ["168", "7 d"], ["720", "30 d"]]} /></div>
			{candles.loading ? <Empty>Loading…</Empty> : pts.length > 1 ? <PriceChart points={pts} height={height} /> : <Empty>{!source?.indexer ? "Price history appears when the indexer is running." : last ? "Not enough trades yet." : "Never traded."}</Empty>}
		</div>
	)
}
