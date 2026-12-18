import { WithTip } from "@/components/silt/ui"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

// One pill: the status dot, the network ("Testnet" is called out so nobody mistakes test SILT for real) and the latest block.
export const NetworkPill = ({ className }: { className?: string }) => {
	const { pick, head, source, error } = useSilt()
	const demo = source?.kind === "mock"
	const badge = demo ? "Demo data" : pick.network?.badge
	const live = !!head?.best && !error
	const text =
		error ??
		(demo
			? "Made-up markets for trying the portal. Nothing here is on chain."
			: `${source?.label ?? "Silt"}${head?.best ? ` · latest block #${(head.best + (source?.heightOffset ?? 0)).toLocaleString("en-US")}` : ""}`)
	return (
		<WithTip text={text}>
			<div
				tabIndex={0}
				data-header-item="pill"
				className={cn("border-foreground/25 bg-card text-foreground inline-flex items-center gap-2.5 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold max-[639px]:gap-2 max-[639px]:px-3 max-[359px]:gap-1.5 max-[359px]:px-2.5 max-[639px]:py-1.5", className)}
			>
				{/* The dot: solid, with a ring of its own colour, so it reads on both themes */}
				<span aria-hidden className={cn("inline-block h-3 w-3 shrink-0 rounded-full", live ? "bg-up shadow-[0_0_0_3px_rgb(var(--c-up)/0.3)]" : error ? "bg-down shadow-[0_0_0_3px_rgb(var(--c-down)/0.3)]" : "bg-foreground/50 shadow-[0_0_0_3px_rgb(var(--c-foreground)/0.2)]")} />
				<span className="max-[399px]:hidden">{badge ?? "Silt"}</span><span className="min-[400px]:hidden">{(badge ?? "Silt").slice(0, 4)}</span>
				<span className="text-foreground/70 font-normal tabular-nums max-[1599px]:hidden">{error ? "offline" : live ? `#${head!.best!.toLocaleString("en-US")}` : "connecting…"}</span>
			</div>
		</WithTip>
	)
}
