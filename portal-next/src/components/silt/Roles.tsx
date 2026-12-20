import { arrow, autoUpdate, FloatingArrow, FloatingFocusManager, flip, offset, shift, useClick, useDismiss, useFloating, useInteractions, useRole } from "@floating-ui/react"
import { useEffect, useRef, useState } from "react"
import { WithTip } from "@/components/silt/ui"
import { cv } from "@/palette"
import { FloatingPortal } from "@/ui/atoms/FloatingPortal"
import { cn } from "@/util/cn"

/** What the chain says an account is. Read by the indexer from chain records only (see indexer/accounts.mjs); nothing is guessed. */
export type Role = { role: "stewards" | "validator" | "subnet-owner" | "subnet-validator" | "subnet-miner"; netuid?: number; waiting?: boolean }

/** The role in words: the tooltip, the screen-reader label and the full list all use this. */
export const roleText = (r: Role): string => {
	switch (r.role) {
		case "stewards": return "Stewards (2-of-3)"
		case "validator": return r.waiting ? "Waiting to become a chain validator" : "Chain validator"
		case "subnet-owner": return `Owner of subnet ${r.netuid}`
		case "subnet-validator": return `Validator on subnet ${r.netuid}`
		case "subnet-miner": return `Miner on subnet ${r.netuid}`
	}
}

// Each role has its own shape (not just a colour): shield, crown, hexagon with a tick, pickaxe, triangle. A waiting candidate is the shield, outlined.
const SHAPES: Record<Role["role"], (waiting?: boolean) => React.ReactNode> = {
	validator: (waiting) => <path d="M8 1.6 2.8 3.6v4.1c0 3 2.1 5.3 5.2 6.7 3.1-1.4 5.2-3.7 5.2-6.7V3.6z" fill={waiting ? "none" : "currentColor"} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />,
	"subnet-owner": () => <path d="M1.8 12.6h12.4l.9-7.1-3.6 3L8 3 4.5 8.5l-3.6-3z" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />,
	"subnet-validator": () => <><path d="M8 1.6l5.6 3.2v6.4L8 14.4l-5.6-3.2V4.8z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="M5.3 8.1l1.9 1.9 3.5-3.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></>,
	"subnet-miner": () => <g transform="rotate(35 8 8)"><path d="M2.6 7C3.8 3.6 12.2 3.6 13.4 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><path d="M8 4.6V14.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></g>,
	stewards: () => <><path d="M8 2.2l6 11H2z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><circle cx="8" cy="10" r="1.3" fill="currentColor" /></>,
}
export const RoleShape = ({ role, className }: { role: Role; className?: string }) => (
	<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" className={cn("inline-block shrink-0 align-middle", className)}>{SHAPES[role.role](role.waiting)}</svg>
)

const Icon = ({ role, bare }: { role: Role; bare?: boolean }) => (
	<WithTip text={roleText(role)} focusable>
		<span role="img" aria-label={roleText(role)} tabIndex={0} className="text-foreground/80 inline-flex cursor-help items-center gap-0.5 rounded">
			<RoleShape role={role} />
			{!bare && role.netuid ? <span className="text-xs tabular-nums">{role.netuid}</span> : null}
		</span>
	</WithTip>
)

const WORD: Record<Role["role"], string> = { stewards: "stewards", validator: "chain validator", "subnet-owner": "owner", "subnet-validator": "validator", "subnet-miner": "miner" }
const SUBNET_ORDER: Role["role"][] = ["subnet-owner", "subnet-validator", "subnet-miner"]
export type RoleGroup = { netuid: number; roles: Role[] }

/** Chain-level roles first (as given: chain validator, stewards), then one group per subnet, by subnet number: owner, validator, miner. */
export const groupRoles = (roles: Role[]): { chain: Role[]; subnets: RoleGroup[] } => {
	const chain = roles.filter((r) => r.netuid === undefined)
	const by = new Map<number, Role[]>()
	for (const r of roles) if (r.netuid !== undefined) by.set(r.netuid, [...(by.get(r.netuid) ?? []), r])
	const subnets = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([netuid, rs]) => ({ netuid, roles: rs.sort((x, y) => SUBNET_ORDER.indexOf(x.role) - SUBNET_ORDER.indexOf(y.role)) }))
	return { chain, subnets }
}
/** "Subnet 12: owner, validator" */
export const groupText = (g: RoleGroup) => `Subnet ${g.netuid}: ${g.roles.map((r) => WORD[r.role]).join(", ")}`

const useNarrow = () => {
	const q = "(max-width: 639px)"
	const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia(q).matches)
	useEffect(() => {
		if (typeof matchMedia !== "function") return
		const m = matchMedia(q), on = () => setNarrow(m.matches)
		m.addEventListener("change", on); return () => m.removeEventListener("change", on)
	}, [])
	return narrow
}

/** The whole list in words, grouped by subnet. A popover with a pointer to its icons; a bottom sheet on a phone. */
const RoleList = ({ roles, onClose, narrow }: { roles: Role[]; onClose: () => void; narrow: boolean }) => {
	const { chain, subnets } = groupRoles(roles)
	return (
		<div data-roles-list>
			{narrow ? <div className="mb-2 flex items-center justify-between"><p className="font-bold">All {roles.length} roles</p><button type="button" onClick={onClose} aria-label="Close" className="border-foreground/20 min-h-[4.4rem] min-w-[4.4rem] rounded-full border text-lg">×</button></div> : null}
			<ul className="space-y-1.5 text-sm">
				{chain.map((r, i) => <li key={"c" + i} className="flex items-center gap-2 whitespace-nowrap"><RoleShape role={r} />{roleText(r)}</li>)}
				{subnets.map((g) => (
					<li key={g.netuid} className="flex items-center gap-2 whitespace-nowrap">
						<span className="inline-flex gap-0.5">{g.roles.map((r, i) => <RoleShape key={i} role={r} />)}</span>{groupText(g)}
					</li>
				))}
			</ul>
		</div>
	)
}

const MorePopover = ({ roles, more }: { roles: Role[]; more: number }) => {
	const [open, setOpen] = useState(false)
	const narrow = useNarrow()
	const arrowRef = useRef<SVGSVGElement>(null)
	const { refs, floatingStyles, context } = useFloating({
		open, onOpenChange: setOpen, placement: "bottom-start", strategy: "fixed",
		middleware: [offset(10), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })],
		whileElementsMounted: autoUpdate,
	})
	const { getReferenceProps, getFloatingProps } = useInteractions([useClick(context), useDismiss(context), useRole(context, { role: "dialog" })])
	const surface = { backgroundColor: cv("tooltipBackground"), color: cv("tooltipForeground"), border: `1px solid ${cv("outlineVariant")}` }
	return (
		<>
			<button ref={refs.setReference} type="button" aria-label={`Show all ${roles.length} roles`} data-roles-more {...getReferenceProps()} className="text-foreground/80 border-foreground/20 min-h-[2.4rem] rounded-full border px-1.5 text-xs font-bold">+{more}</button>
			{open ? (
				<FloatingPortal>
					<FloatingFocusManager context={context} modal={narrow} initialFocus={narrow ? 0 : -1} returnFocus>
						{narrow ? (
							<div className="fixed inset-0 z-[60] flex items-end" style={{ background: "rgba(0,0,0,.5)" }} onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
								<div ref={refs.setFloating} {...getFloatingProps()} aria-label="All roles" aria-modal="true" data-roles-sheet className="max-h-[70vh] w-full overflow-auto rounded-t-2xl p-4 pb-8 shadow-2xl" style={surface}>
									<RoleList roles={roles} onClose={() => setOpen(false)} narrow />
								</div>
							</div>
						) : (
							<div ref={refs.setFloating} {...getFloatingProps()} aria-label="All roles" data-roles-popover className="z-[60] w-max max-w-[min(24rem,calc(100vw-1.6rem))] rounded-lg p-3 shadow-2xl" style={{ ...floatingStyles, ...surface, zIndex: 60 }}>
								<FloatingArrow ref={arrowRef} context={context} width={14} height={7} fill={cv("tooltipBackground")} stroke={cv("outlineVariant")} strokeWidth={1} />
								<RoleList roles={roles} onClose={() => setOpen(false)} narrow={false} />
							</div>
						)}
					</FloatingFocusManager>
				</FloatingPortal>
			) : null}
		</>
	)
}

/**
 * Role icons grouped by subnet: chain-level roles first, then "SN12 [owner][validator]" for each subnet, up to `max` icons.
 * Only what doesn't fit goes behind "+N", which opens the whole list in words.
 */
export const RoleIcons = ({ roles, max = 6, className }: { roles: Role[] | undefined | null; max?: number; className?: string }) => {
	if (!roles?.length) return null
	const { chain, subnets } = groupRoles(roles)
	let used = chain.length
	const shown: RoleGroup[] = []
	for (const g of subnets) {
		if (shown.length && used + g.roles.length > max) break
		shown.push(g); used += g.roles.length
	}
	const more = roles.length - chain.length - shown.reduce((n, g) => n + g.roles.length, 0)
	return (
		<span data-roles className={cn("inline-flex flex-wrap items-center gap-x-2.5 gap-y-1", className)}>
			{chain.map((r, i) => <Icon key={"c" + i} role={r} />)}
			{shown.map((g) => (
				<span key={g.netuid} data-role-group={g.netuid} role="group" aria-label={groupText(g)} className="inline-flex items-center gap-0.5">
					<span className="text-foreground/70 mr-0.5 text-xs tabular-nums">SN{g.netuid}</span>
					{g.roles.map((r, i) => <Icon key={i} role={r} bare />)}
				</span>
			))}
			{more > 0 ? <MorePopover roles={roles} more={more} /> : null}
		</span>
	)
}

/** One line above the table that says what each icon means. */
export const RoleLegend = ({ className }: { className?: string }) => {
	const items: Role[] = [{ role: "validator" }, { role: "subnet-owner", netuid: undefined }, { role: "subnet-validator" }, { role: "subnet-miner" }, { role: "stewards" }]
	const words = ["chain validator (outlined: waiting)", "subnet owner", "subnet validator", "subnet miner", "stewards"]
	return (
		<p aria-label="What the icons mean" className={cn("text-foreground/70 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm", className)}>
			{items.map((r, i) => (
				<span key={i} className="inline-flex items-center gap-1.5">
					{i ? <span aria-hidden="true">·</span> : null}
					<RoleShape role={r} />{words[i]}
				</span>
			))}
		</p>
	)
}
