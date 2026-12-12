import { useEffect, useState } from "react"
import { useSilt } from "@/silt/SiltProvider"

// SHELL PROOF: live chain figures through the new portal. The real explorer home (Taostats layout:
// tiles, latest blocks and transactions, search) replaces this next.
const Tile = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
	<div className="bg-card border-foreground/10 rounded-lg border p-4" title={hint}>
		<div className="text-foreground/60 text-sm">{label}</div>
		<div className="mt-1 text-2xl tabular-nums">{value}</div>
	</div>
)

export const ExplorerHome = () => {
	const { source, head } = useSilt()
	const [blocks, setBlocks] = useState<any[] | null>(null)
	useEffect(() => {
		if (!source) return
		return source.onBlocks?.(setBlocks)
	}, [source])
	const n = (x?: number) => (x ? x.toLocaleString("en-US") : "—")
	return (
		<section className="py-4">
			<h1 className="font-surtexpanded text-3xl">Explorer</h1>
			<p className="text-foreground/60 mt-2">Blocks, transactions and accounts on {source?.label ?? "Silt"}, live.</p>
			<div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
				<Tile label="Latest block" value={n(head?.best)} hint="The newest block on the network." />
				<Tile label="Confirmed" value={n(head?.finalized)} hint="The newest block that can never be undone." />
				<Tile label="Blocks shown" value={String(blocks?.length ?? 0)} />
			</div>
			<ul className="mt-6 divide-y divide-white/10">
				{(blocks ?? []).slice(0, 10).map((b) => (
					<li key={b.height} className="flex justify-between py-2 tabular-nums">
						<span>#{b.height.toLocaleString("en-US")}</span>
						<span className="text-foreground/60">{b.signed} transactions</span>
					</li>
				))}
			</ul>
		</section>
	)
}
