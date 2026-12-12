import { WithTip } from "@/components/silt/ui"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

// Which network, and the latest block. "Testnet" is called out so nobody mistakes test SILT for real.
export const NetworkPill = ({ className }: { className?: string }) => {
	const { pick, head, source, error } = useSilt()
	const demo = source?.kind === "mock"
	const badge = demo ? "Demo data" : pick.network?.badge
	const live = !!head?.best
	const text =
		error ??
		(demo
			? "Made-up markets for trying the portal. Nothing here is on chain."
			: `${source?.label ?? "Silt"}${head?.best ? ` · latest block #${head.best.toLocaleString("en-US")}` : ""}`)
	return (
		<WithTip text={text}>
		<div
			tabIndex={0}
			className={cn("border-foreground/10 text-foreground/80 items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm", className)}
		>
			{badge ? <span className="bg-primary/20 text-primary rounded px-1.5 text-xs font-bold">{badge}</span> : null}
			<span aria-hidden className={cn("inline-block h-2 w-2 rounded-full", live ? "bg-up" : "bg-foreground/30")} />
			<span className="tabular-nums max-[1499px]:hidden">{error ? "offline" : live ? `#${head!.best!.toLocaleString("en-US")}` : "connecting…"}</span>
		</div>
		</WithTip>
	)
}
