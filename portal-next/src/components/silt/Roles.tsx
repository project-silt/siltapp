import { useEffect, useRef, useState } from "react"
import { WithTip } from "@/components/silt/ui"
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

const Icon = ({ role }: { role: Role }) => (
	<WithTip text={roleText(role)} focusable>
		<span role="img" aria-label={roleText(role)} tabIndex={0} className="text-foreground/80 inline-flex cursor-help items-center gap-0.5 rounded">
			<RoleShape role={role} />
			{role.netuid ? <span className="text-xs tabular-nums">{role.netuid}</span> : null}
		</span>
	</WithTip>
)

/** Up to `max` role icons, then "+N" that opens the whole list in words. */
export const RoleIcons = ({ roles, max = 3, className }: { roles: Role[] | undefined | null; max?: number; className?: string }) => {
	const [open, setOpen] = useState(false)
	const box = useRef<HTMLSpanElement>(null)
	useEffect(() => {
		if (!open) return
		const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
		document.addEventListener("pointerdown", off); document.addEventListener("keydown", esc)
		return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc) }
	}, [open])
	if (!roles?.length) return null
	const shown = roles.slice(0, max), more = roles.length - shown.length
	return (
		<span ref={box} data-roles className={cn("relative inline-flex items-center gap-1.5", className)}>
			{shown.map((r, i) => <Icon key={i} role={r} />)}
			{more > 0 ? (
				<>
					<button type="button" aria-expanded={open} aria-label={`Show all ${roles.length} roles`} onClick={() => setOpen(!open)} className="text-foreground/80 border-foreground/20 rounded-full border px-1.5 text-xs font-bold tabular-nums">+{more}</button>
					{open ? (
						<ul role="list" className="bg-card border-foreground/15 absolute left-0 top-full z-30 mt-1 w-max max-w-[16rem] rounded-lg border p-2 text-sm shadow-lg">
							{roles.map((r, i) => <li key={i} className="flex items-center gap-2 py-0.5 whitespace-nowrap"><RoleShape role={r} />{roleText(r)}</li>)}
						</ul>
					) : null}
				</>
			) : null}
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
