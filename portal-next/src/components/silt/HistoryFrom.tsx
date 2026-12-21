import { useRead } from "@/hooks/useSilt"
import { shownHeight, useHeightOffset } from "@/lib/heights"
import { useSilt } from "@/silt/SiltProvider"

/**
 * Where the indexer's history starts. A node that keeps only recent state is indexed from a later block, and nobody should read the gap as "no activity".
 * Says nothing when the index holds the whole chain (from block 1) or when it can't be read.
 */
export const HistoryFrom = ({ what = "Activity", className }: { what?: string; className?: string }) => {
	const { source } = useSilt()
	const off = useHeightOffset()
	const f = useRead<number | null>(source?.indexerFrom ? () => source.indexerFrom() : null, [source], { every: 300_000 })
	if (!f.data || f.data <= 1) return null
	return <p data-history-from className={className ?? "text-foreground/60 mt-2 text-sm"}>{what} from block {shownHeight(f.data, off).toLocaleString("en-US")}. Earlier blocks aren’t listed here yet; that is not the same as no activity.</p>
}
