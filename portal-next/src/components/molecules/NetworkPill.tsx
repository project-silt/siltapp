import { useRouterState } from "@tanstack/react-router"
import { autoUpdate, FloatingFocusManager, flip, offset, shift, useClick, useDismiss, useFloating, useInteractions, useRole, useListNavigation } from "@floating-ui/react"
import { useRef, useState } from "react"
import { WithTip } from "@/components/silt/ui"
import { SITES, siteOfHost, switchUrl, type SiteKey } from "@/lib/networkSwitch"
import { cv } from "@/palette"
import { useSilt } from "@/silt/SiltProvider"
import { FloatingPortal } from "@/ui/atoms/FloatingPortal"
import { cn } from "@/util/cn"

// One pill: the status dot, the network ("Testnet" is called out so nobody mistakes test SILT for real) and the latest block.
export const NetworkPill = ({ className }: { className?: string }) => {
	const { pick, head, source, error } = useSilt()
	// null on a local or unknown host: no switch is offered (the mock chain can ask for one in tests)
	const here = siteOfHost(location.hostname) ?? (pick?.mode === "mock" ? (((k) => (typeof k === "string" && Object.hasOwn(SITES, k) ? (k as SiteKey) : null))((globalThis as any).__SILT_MOCK_SITE)) : null)
	const path = useRouterState({ select: (st) => st.location.pathname })
	const [open, setOpen] = useState(false)
	const listRef = useRef<Array<HTMLElement | null>>([])
	const [active, setActive] = useState<number | null>(null)
	const { refs, floatingStyles, context } = useFloating({
		open, onOpenChange: setOpen, placement: "bottom-end", strategy: "fixed",
		middleware: [offset(8), flip(), shift({ padding: 8 })], whileElementsMounted: autoUpdate,
	})
	const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
		useClick(context), useDismiss(context), useRole(context, { role: "menu" }),
		useListNavigation(context, { listRef, activeIndex: active, onNavigate: setActive, loop: true }),
	])
	const go = (to: SiteKey) => { setOpen(false); if (to !== here) location.assign(switchUrl(to, path)) }
	const surface = { backgroundColor: cv("tooltipBackground"), color: cv("tooltipForeground"), border: `1px solid ${cv("outlineVariant")}` }
	const demo = source?.kind === "mock"
	const badge = demo ? "Demo data" : pick.network?.badge ?? (here ? SITES[here].label : undefined) // siltapp.io says "Mainnet", like the menu
	const live = !!head?.best && !error
	const text =
		error ??
		(demo
			? "Made-up markets for trying the portal. Nothing here is on chain."
			: `${source?.label ?? "Silt"}${head?.best ? ` · latest block #${(head.best + (source?.heightOffset ?? 0)).toLocaleString("en-US")}` : ""}`)
	const pill = (
			<div
				ref={here ? refs.setReference : undefined}
				{...(here ? getReferenceProps() : {})}
				tabIndex={0}
				role={here ? "button" : undefined}
				aria-haspopup={here ? "menu" : undefined}
				aria-expanded={here ? open : undefined}
				aria-label={here ? `Network: ${SITES[here].label}. Switch network` : undefined}
				data-header-item="pill"
				className={cn(here && "cursor-pointer", "border-foreground/25 bg-card text-foreground inline-flex items-center gap-2.5 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold max-[639px]:gap-2 max-[639px]:px-3 max-[359px]:gap-1.5 max-[359px]:px-2.5 max-[639px]:py-1.5", className)}
			>
				{/* The dot: solid, with a ring of its own colour, so it reads on both themes */}
				<span aria-hidden className={cn("inline-block h-3 w-3 shrink-0 rounded-full", live ? "bg-up shadow-[0_0_0_3px_rgb(var(--c-up)/0.3)]" : error ? "bg-down shadow-[0_0_0_3px_rgb(var(--c-down)/0.3)]" : "bg-foreground/50 shadow-[0_0_0_3px_rgb(var(--c-foreground)/0.2)]")} />
				<span className="max-[399px]:hidden">{badge ?? "Silt"}</span><span className="min-[400px]:hidden">{(badge ?? "Silt").slice(0, 4)}</span>
				<span className="text-foreground/70 font-normal tabular-nums max-[1599px]:hidden">{error ? "offline" : live ? `#${head!.best!.toLocaleString("en-US")}` : "connecting…"}</span>
			</div>
	)
	// A switchable pill opens a menu (its status line is the menu's first line); otherwise the status is a tooltip.
	if (!here) return <WithTip text={text}>{pill}</WithTip>
	return (
		<>
			{pill}
			{here && open ? (
				<FloatingPortal>
					<FloatingFocusManager context={context} initialFocus={-1} returnFocus>
						<div ref={refs.setFloating} {...getFloatingProps()} data-network-menu aria-label="Network" className="z-[60] w-max min-w-44 max-w-[min(20rem,calc(100vw-1rem))] rounded-lg p-1.5 shadow-2xl" style={{ ...floatingStyles, ...surface }}>
							<p data-network-status className="px-3 pb-1.5 pt-1 text-xs opacity-70">{text}</p>
							{(Object.keys(SITES) as SiteKey[]).map((k, i) => (
								<button
									key={k} type="button" role="menuitemradio" aria-checked={k === here} data-network-option={k}
									ref={(el) => { listRef.current[i] = el }}
									{...getItemProps({ onClick: () => go(k) })}
									className="hover:bg-foreground/10 focus-visible:bg-foreground/10 flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-bold"
								>
									<span aria-hidden className="inline-block w-4 text-center">{k === here ? "✓" : ""}</span>
									<span>{SITES[k].label}<span className="block text-xs font-normal opacity-70">{SITES[k].host}</span></span>
								</button>
							))}
						</div>
					</FloatingFocusManager>
				</FloatingPortal>
			) : null}
		</>
	)
}
