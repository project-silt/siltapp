// Small building blocks in Talisman Portal's look (Tailwind tokens from its theme).
import { useSubnetLogo } from "@/lib/logo"
import { Link } from "@tanstack/react-router"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { useNow } from "@/lib/clock"
import { ago, amount, amountFull, formatDaily, HIGH_DAILY_TIP, isHighDaily, localTime } from "@/lib/format"
import { shortAddr } from "@/silt/siltForm"
import { useIsTestnet } from "@/lib/testnet"
import { Live } from "@/components/silt/Live"
import { isGenesis, shownHeight, useHeightOffset } from "@/lib/heights"
import bannerDark from "@/assets/banner.svg"
import bannerLight from "@/assets/banner-light.svg"

import { Tooltip } from "@/ui/atoms/Tooltip"
import { explain } from "@silt/lib/glossary.mjs"
import { SearchBox } from "@/components/silt/SearchBox"
import { cn } from "@/util/cn"

export const PageHead = ({ title, sub, right, action }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; action?: ReactNode }) => (
	// Estuary banner art sits behind the title, on the right only; the words stay on a calm area of plain card colour
	// (a near-solid veil under the text, the art fading in to the right of it). Checked at 4.5:1 by `pnpm check:banner`.
	// Controls (tabs, filters, buttons) go on their own row below the banner, never on the art.
	<div className="mb-6">
		<div className="bg-card relative overflow-hidden rounded-lg">
			<div className="banner-dark pointer-events-none absolute inset-y-0 right-0 left-0 opacity-20 sm:left-[45%] sm:opacity-100 bg-[right_center] bg-no-repeat [background-size:auto_100%]" style={{ backgroundImage: `url(${bannerDark})` }} aria-hidden />
			<div className="banner-light pointer-events-none absolute inset-y-0 right-0 left-0 opacity-20 sm:left-[45%] sm:opacity-100 bg-[right_center] bg-no-repeat [background-size:auto_100%]" style={{ backgroundImage: `url(${bannerLight})` }} aria-hidden />
			<div className="from-card via-card/95 absolute inset-0 bg-gradient-to-r from-[50%] to-transparent to-[92%] max-sm:hidden" aria-hidden />
			<div data-banner-text className="relative px-6 py-5 sm:max-w-[58%]">
				<h1 className="font-surtexpanded text-2xl font-bold">{title}</h1>
				{sub ? <p className="text-foreground/85 mt-1 max-w-[64ch] text-[1.7rem] leading-snug">{sub}</p> : null}
				{action ? <div className="mt-3 flex flex-wrap items-center gap-3">{action}</div> : null}
			</div>
		</div>
		{right ? <div className="mt-3 flex flex-wrap items-center justify-end gap-3">{right}</div> : null}
	</div>
)

export const Panel = ({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) => (
	<section className={cn("bg-card border-foreground/10 rounded-lg border p-4", className)}>
		{title || right ? (
			<div className="mb-3 flex items-center justify-between gap-3">
				{title ? <h2 className="text-lg font-bold">{title}</h2> : <span />}
				{right}
			</div>
		) : null}
		{children}
	</section>
)

/** Talisman's own Tooltip: instant on hover, on keyboard focus and on a tap. No native title attributes. */
export const Tip = ({ label, text, icon = false, infoOnly = false }: { label: ReactNode; text: string; icon?: boolean; infoOnly?: boolean }) => {
	if (!text || !text.trim()) return <>{label}</> // a hint with no text is not drawn
	if (infoOnly) return <Tooltip content={<><b>{String(label).replace(/\s*[▴▾]/g, "")}</b><span className="mt-0.5 block">{text}</span></>}><span tabIndex={0} role="img" aria-label={`About ${String(label)}`} className="text-muted-foreground hover:text-foreground focus:text-foreground ml-1 inline-flex min-h-[2.4rem] min-w-[2.4rem] cursor-help items-center justify-center text-xs">ⓘ</span></Tooltip>
	const content = typeof label === "string" ? <><b>{label.replace(/\s*[▴▾]/g, "")}</b><span className="mt-0.5 block">{text}</span></> : text
	return (
		<Tooltip content={content}>
			{icon ? (
				<span>
					{label}
					<span tabIndex={0} role="img" aria-label={`About ${typeof label === "string" ? label : "this"}`} className="text-muted-foreground hover:text-foreground focus:text-foreground ml-1.5 cursor-help text-xs">ⓘ</span>
				</span>
			) : (
				<span tabIndex={0} className="decoration-foreground/40 cursor-help underline decoration-dotted underline-offset-4">
					{label}
				</span>
			)}
		</Tooltip>
	)
}
/** Explains an element that is already focusable (a link or button), or plain text, without changing its look. */
export const WithTip = ({ text, children, focusable = false }: { text?: string | null; children: ReactNode; focusable?: boolean }) =>
	text ? (
		<Tooltip content={text}>{focusable ? <>{children}</> : <span tabIndex={0} className="cursor-help">{children}</span>}</Tooltip>
	) : (
		<>{children}</>
	)
/** A heading or label: its own explanation, or the shared glossary's. */
export const Termed = ({ label, tip, icon }: { label: ReactNode; tip?: string | null; icon?: boolean }) => {
	const text = tip ?? (typeof label === "string" ? (explain(label) ?? (/^[A-Z][A-Z0-9]{1,7}$/.test(label) ? `${label} is this subnet’s token.` : null)) : null)
	return text ? <Tip label={label} text={text} icon={icon} /> : <>{label}</>
}

export const Stat = ({ label, tip, value, note, muted }: { label: string; tip?: string; value: ReactNode | undefined; note?: ReactNode; muted?: boolean }) => (
	<div className="bg-card border-foreground/10 min-h-[7.2rem] min-w-0 rounded-lg border p-4">
		<dt className="text-foreground/60 text-sm"><Termed label={label} tip={tip} /></dt>
		<dd className={cn("mt-1 break-words tabular-nums sm:whitespace-nowrap", muted ? "text-foreground/60 text-sm" : "text-xl font-bold sm:text-2xl")}>{value === undefined ? <span className="bg-foreground/10 inline-block h-[1.1em] w-24 animate-pulse rounded align-middle" role="status" aria-label="Loading" /> : typeof value === "string" ? <Live>{value}</Live> : value}</dd>
		{note ? <p className="text-foreground/60 mt-1 text-sm">{note}</p> : null}
	</div>
)

export const Chip = ({ tone = "neutral", children, title }: { tone?: "ok" | "bad" | "warn" | "neutral"; children: ReactNode; title?: string }) => (
	<WithTip text={title}>
	<span
		className={cn(
			"inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold",
			tone === "ok" && "bg-up/15 text-up",
			tone === "bad" && "bg-down/15 text-down",
			tone === "warn" && "bg-warn/15 text-warn",
			tone === "neutral" && "bg-foreground/10 text-foreground/70",
		)}
	>
		{children}
	</span>
	</WithTip>
)

export const Tabs = <T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (v: T) => void; label: string }) => (
	<div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto">
		{options.map(([v, text]) => (
			<button
				key={v}
				type="button"
				role="tab"
				aria-selected={v === value}
				onClick={() => onChange(v)}
				className={cn("whitespace-nowrap rounded-full px-5 py-2.5 text-base font-bold", v === value ? "bg-primary text-primary-foreground" : "text-foreground/60 hover:text-foreground")}
			>
				{text}
			</button>
		))}
	</div>
)

export const CopyButton = ({ text, label = "Copy to clipboard" }: { text: string; label?: string }) => {
	const [done, setDone] = useState<string | null>(null)
	return (
		<Tooltip content={done ?? label}>
		<button
			type="button"
			aria-label={done ?? label}
			className="text-foreground/70 hover:text-foreground relative -my-1.5 inline-grid h-[3.2rem] w-[3.2rem] shrink-0 place-items-center rounded-full align-middle"
			onClick={async () => {
				try {
					await navigator.clipboard.writeText(text)
					setDone("Copied")
				} catch {
					setDone("Select and copy")
				}
				setTimeout(() => setDone(null), 1500)
			}}
		>
			<svg aria-hidden viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
				{done === "Copied" ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" /></>}
			</svg>
			<span role="status" className="sr-only">{done}</span>
		</button>
		</Tooltip>
	)
}

/** The address as the person should copy it: the 5… form. */
export const AddressCopy = ({ address }: { address: string }) => <CopyButton text={address} label="Copy address" />

/** A round coloured avatar with the market's letter (or its number when it has no letter): the same colour for the same subnet everywhere. */
export const Avatar = ({ glyph, name, netuid, size = 3.2 }: { glyph?: string | null; name?: string | null; netuid: number; size?: number }) => {
	const first = (glyph && /[\p{L}\p{N}]/u.test(glyph) ? glyph : null) ?? (name ?? "").match(/[\p{L}\p{N}]/u)?.[0] ?? String(netuid)
	const hue = (netuid * 47 + 215) % 360
	const logo = useSubnetLogo(netuid)
	const [broken, setBroken] = useState(false)
	return (
		<span
			aria-hidden
			className="grid shrink-0 select-none place-items-center overflow-hidden rounded-full font-bold leading-none text-white"
			style={{ width: `${size}rem`, height: `${size}rem`, fontSize: `${size * 0.46}rem`, background: `hsl(${hue} 48% 31%)` }}
		>
			{logo && !broken ? <img src={logo} alt="" width={64} height={64} decoding="async" className="h-full w-full object-cover" onError={() => setBroken(true)} /> : first.toUpperCase().slice(0, 2)}
		</span>
	)
}

/** The Silt address under the title: the 5… address, whole on wide screens, with copy. */
export const AddressLine = ({ address }: { address: string }) => (
	<span className="block font-mono text-sm break-all">
		<span className="hidden md:inline">{address}</span>
		<span className="md:hidden">{address.slice(0, 12)}…{address.slice(-8)}</span> <CopyButton text={address} />
	</span>
)

const linkCls = "text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground tabular-nums"
/** A link to a block, given the number the chain reports (its own count, from 0). The page shows the network height: with an offset (400,000 on
 *  mainnet) block 1 is #400,001 and the genesis block reads "Genesis", never "#400,000". */
export const BlockLink = ({ n }: { n: number }) => {
	const off = useHeightOffset()
	if (isGenesis(n, off)) return <Link to="/block/$id" params={{ id: "genesis" }} className={linkCls}>Genesis</Link>
	const shown = shownHeight(n, off)
	return (
		<Link to="/block/$id" params={{ id: String(shown) }} className={linkCls}>
			#{shown.toLocaleString("en-US")}
		</Link>
	)
}
export const TxLink = ({ hash }: { hash: string }) => (
	<Link to="/tx/$hash" params={{ hash }} className={cn(linkCls, "whitespace-nowrap font-mono text-xs")}>
		{hash.slice(0, 10)}…{hash.slice(-6)}
	</Link>
)
/** "Get free test SILT": only on the testnet, for someone who has too little. Never rendered on mainnet. */
export const FaucetLink = ({ className }: { className?: string }) => {
	const testnet = useIsTestnet()
	return testnet ? <Link to="/faucet" className={cn("text-link underline underline-offset-4", className)}>Get free test SILT</Link> : null
}

/**
 * A small line under a page's numbers for a read that is slow or failing. The numbers stay on screen the whole time:
 * "Updating…" shows only if a refresh takes more than 1.5 s, and a refresh that failed says so, with a "Try again" button.
 */
export const ReadNote = ({ read, className }: { read: { refreshing: boolean; stale: boolean; retry: () => void }; className?: string }) => {
	const [slow, setSlow] = useState(false)
	useEffect(() => {
		if (!read.refreshing) { setSlow(false); return }
		const t = setTimeout(() => setSlow(true), 1500)
		return () => clearTimeout(t)
	}, [read.refreshing])
	if (read.stale) return <p role="status" className={cn("text-foreground/60 text-sm", className)}>Couldn’t update just now. These are the last numbers we read. <button type="button" className="underline underline-offset-4" onClick={read.retry}>Try again</button></p>
	if (slow) return <p role="status" className={cn("text-foreground/60 text-sm", className)}>Updating…</p>
	return null
}

export const AccountLink = ({ address, label }: { address: string; label?: string }) => (
	<WithTip text={label && label === address ? null : address} focusable>
		<Link to="/account/$address" params={{ address }} className={cn(linkCls, "whitespace-nowrap font-mono text-[0.95em]")}>
			{label ?? shortAddr(address)}
		</Link>
	</WithTip>
)
/** An address as plain text (no link): shortened, the full value on hover. */
export const AddressText = ({ address }: { address: string }) => <span title={address}>{shortAddr(address)}</span>
/** A long id: whole on wide screens, shortened on a phone, with a copy button either way. */
export const HashText = ({ value }: { value: string }) => (
	<span className="font-mono text-xs">
		<span className="hidden break-all md:inline">{value}</span>
		<span className="md:hidden">{value.slice(0, 12)}…{value.slice(-8)}</span> <CopyButton text={value} />
	</span>
)
/** "N s ago", from the page's one clock (lib/clock.ts). */
export const Ago = ({ ms }: { ms: number | null | undefined }) => <>{ago(ms, useNow())}</>
export const When = ({ ms }: { ms: number | null | undefined }) => (
	<WithTip text={ms ? localTime(ms) : null}>
		<span className="text-foreground/60"><Ago ms={ms} /></span>
	</WithTip>
)

export const Kv = ({ rows }: { rows: [string, ReactNode][] }) => (
	<dl className="divide-foreground/10 divide-y">
		{rows.map(([k, v]) => (
			<div key={k} className="grid items-baseline gap-0.5 py-2.5 sm:grid-cols-[16rem_1fr] sm:gap-4">
				<dt className="text-foreground/60 text-sm"><Termed label={k} icon /></dt>
				<dd className="min-w-0 break-words text-sm">{v}</dd>
			</div>
		))}
	</dl>
)

export const inputCls = "bg-card border-control focus:border-primary min-w-0 rounded-full border px-5 py-3 text-base outline-none"

/** Placeholder rows at the final row height, so the page doesn't jump when the data arrives. */
export const Skeleton = ({ rows = 6, className, rowClass = "h-[3.6rem]" }: { rows?: number; className?: string; rowClass?: string }) => (
	<div aria-busy="true" aria-label="Loading" className={cn("animate-pulse", className)}>
		{Array.from({ length: rows }, (_, i) => (
			<div key={i} className={cn("border-foreground/5 flex items-center border-b last:border-0", rowClass)}>
				<div className="bg-foreground/10 h-3 rounded" style={{ width: `${60 + ((i * 17) % 35)}%` }} />
			</div>
		))}
	</div>
)

/** An amount that fits its tile; compacted from a billion up, with the whole number on hover. */
export const Amt = ({ g, dp = 2, min = 2, unit }: { g: bigint | null | undefined; dp?: number; min?: number; unit?: string }) => {
	const short = amount(g, { dp, min }), full = amountFull(g, { dp, min })
	const text = short + (unit ? " " + unit : "")
	return short === full ? <Live>{text}</Live> : <WithTip text={full + (unit ? " " + unit : "")}><Live>{text}</Live></WithTip>
}

/** Collapsed raw chain data, for those who want it. */
export const Raw = ({ label = "Raw data", text }: { label?: string; text: string }) => (
	<details className="text-foreground/60 mt-2 text-xs">
		<summary className="cursor-pointer select-none">{label}</summary>
		<pre className="text-foreground/70 mt-1 max-h-72 overflow-auto font-mono whitespace-pre-wrap break-all">{text}</pre>
	</details>
)

/** Shown while no subnet is registered: why the list is empty and what comes next. */
export const NoSubnets = ({ what = "No subnets yet." }: { what?: string }) => (
	<p className="text-foreground/70 py-8 text-center text-base" data-no-subnets>{what} The first one can be registered on the <Link to="/subnets/register" className="text-link underline underline-offset-4">Register page</Link>.</p>
)

/** Said on Validators and Stake while one validator makes the blocks. Drawn from the chain's own active set, so it goes away by itself when more join. */
export const OneValidatorNote = ({ active }: { active: number | undefined }) =>
	active === 1 ? <p className="text-foreground/70 mb-3 text-base" data-one-validator>Silt runs with one chain validator for now. More join after testing is finished.</p> : null

export const Empty = ({ children }: { children: ReactNode }) => <p className="text-foreground/60 py-6 text-center">{children}</p>
export const ErrorBox = ({ children, search, onRetry }: { children: ReactNode; search?: boolean; onRetry?: () => void }) => (
	<>
		<ErrorBoxInner>
			{children}
			{onRetry ? <> <button type="button" className="underline underline-offset-4" onClick={onRetry}>Try again</button></> : null}
		</ErrorBoxInner>
		{search ? <div className="mt-4"><SearchBox /></div> : null}
	</>
)
const ErrorBoxInner = ({ children }: { children: ReactNode }) => (
	<div role="alert" className="border-down/40 bg-down/10 rounded-lg border p-4">
		{children}
	</div>
)

export type Column<R> = {
	key: string
	label: ReactNode
	cell: (r: R) => ReactNode
	num?: boolean
	hideOnPhone?: boolean
	/** Stays in view (with its background) while the table scrolls sideways; the first column by default. */
	sticky?: boolean
	/** Shown only on screens 1600 px and wider. */
	wide?: boolean
	/** Makes the column sortable: a number or text to compare; null sorts last. */
	sort?: (r: R) => number | string | null | undefined
	/** A share of the table (e.g. "30%"), used when the table is `fixed`. */
	width?: string
}
/** A table that scrolls sideways on a phone instead of squeezing; columns can be hidden on phones and sorted. */
/** A horizontally scrolling box with a fade on the right edge while there is more to scroll to. */
function ScrollBox({ children }: { children: ReactNode }) {
	const ref = useRef<HTMLDivElement>(null)
	const [more, setMore] = useState(false)
	const [scrolled, setScrolled] = useState(false)
	const check = () => {
		const el = ref.current
		if (el) { setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4); setScrolled(el.scrollLeft > 2) }
	}
	useEffect(() => {
		check()
		const ro = new ResizeObserver(check)
		if (ref.current) ro.observe(ref.current)
		return () => ro.disconnect()
	})
	return (
		<div className="relative">
			{/* The hint is above the table, so it is seen before the sideways scroll is needed. */}
			{more || scrolled ? <p className="text-foreground/70 mb-2 text-sm" data-scroll-hint>Scroll sideways to see more columns →</p> : null}
			<div ref={ref} onScroll={check} data-scrolled={scrolled} className="group/sb relative -mx-4 overflow-x-auto px-4">
				{children}
			</div>
			{more ? (
				<div aria-hidden className="from-card via-card/80 pointer-events-none absolute inset-y-0 -right-4 flex w-20 items-center justify-end bg-gradient-to-l to-transparent pr-1">
					<span className="text-foreground/70 text-2xl leading-none">›</span>
				</div>
			) : null}
		</div>
	)
}

// A column that stays in view while the table scrolls sideways: opaque, covers the strip to its left, and gets an edge once something has scrolled under it.
const STICKY = "bg-card sticky left-0 before:absolute before:inset-y-0 before:-left-4 before:w-4 before:bg-card before:content-[''] after:absolute after:inset-y-0 after:right-0 after:w-px after:content-[''] group-data-[scrolled=true]/sb:after:bg-foreground/40"

export function DataTable<R>({
	rows,
	columns,
	empty,
	rowKey,
	defaultSort,
	onRowClick,
	fixed,
}: {
	rows: R[]
	columns: Column<R>[]
	empty: ReactNode
	rowKey: (r: R, i: number) => string
	defaultSort?: { key: string; dir: 1 | -1 }
	onRowClick?: (r: R) => void
	/** Columns keep their widths (from `width`) whatever the cells hold, so a live table never moves sideways. */
	fixed?: boolean
}) {
	const [sort, setSort] = useState(defaultSort ?? null)
	const col = sort && columns.find((c) => c.key === sort.key)
	const shown = useMemo(() => {
		if (!col?.sort || !sort) return rows
		const f = col.sort
		return [...rows].sort((a, b) => {
			const x = f(a), y = f(b)
			if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1
			if (y === null || y === undefined) return -1
			return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
		})
	}, [rows, col, sort])
	if (!rows.length) return <Empty>{empty}</Empty>
	return (
		<ScrollBox>
			<table className={cn("w-full text-left text-sm", fixed && "table-fixed")}>
				<thead>
					<tr className="text-foreground/60 border-foreground/10 border-b">
						{columns.map((c) => {
							const on = sort?.key === c.key
							return (
								<th
									key={c.key}
									style={fixed && c.width ? { width: c.width } : undefined}
									aria-sort={on ? (sort!.dir === 1 ? "ascending" : "descending") : undefined}
									className={cn("whitespace-nowrap py-2 pr-4 text-xs font-normal", c.num && "text-right", c.hideOnPhone && "hidden md:table-cell", c.wide && "max-[1599px]:!hidden", (c.sticky ?? c === columns[0]) && STICKY + " z-[2]", c.sticky && "w-[13rem] min-w-[13rem] max-w-[13rem] md:w-[18rem] md:min-w-[18rem] md:max-w-[18rem]")}
								>
									{c.sort ? (
										<span className="inline-flex items-center">
											<button type="button" className={cn("hover:text-foreground min-h-[2.4rem] min-w-[2.4rem] py-1", on && "text-foreground")} onClick={() => setSort({ key: c.key, dir: on ? (sort!.dir === 1 ? -1 : 1) : -1 })}>
												{typeof c.label === "string" && explain(c.label) ? c.label : <Termed label={c.label} />}
												{on ? (sort!.dir === 1 ? " ▲" : " ▼") : <span aria-hidden className="text-muted-foreground"> ⇅</span>}
											</button>
											{/* The explanation has its own small ⓘ, so tapping the heading sorts and tapping the ⓘ explains. */}
											{typeof c.label === "string" && explain(c.label) ? <Tip label={c.label} text={explain(c.label)!} icon={false} infoOnly /> : null}
										</span>
									) : (
										<Termed label={c.label} />
									)}
								</th>
							)
						})}
					</tr>
				</thead>
				<tbody>
					{shown.map((r, i) => (
						<tr
							key={rowKey(r, i)}
							className={cn("border-foreground/5 border-b last:border-0", onRowClick && "hover:bg-foreground/5 cursor-pointer")}
							onClick={onRowClick ? (e) => !(e.target as HTMLElement).closest("a,button") && onRowClick(r) : undefined}
						>
							{columns.map((c) => (
								<td key={c.key} className={cn("h-[3.6rem] py-1 pr-4 align-middle", c.num && "whitespace-nowrap text-right tabular-nums", c.hideOnPhone && "hidden md:table-cell", c.wide && "max-[1599px]:!hidden", (c.sticky ?? c === columns[0]) && STICKY + " z-[1]", c.sticky && "w-[13rem] min-w-[13rem] max-w-[13rem] md:w-[18rem] md:min-w-[18rem] md:max-w-[18rem]", c.sticky === undefined && c === columns[0] && "max-w-[9.5rem] md:max-w-none")}>
									{(() => { const out = c.cell(r); return c.num && typeof out === "string" ? <Live>{out}</Live> : out })()}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</ScrollBox>
	)
}

/** A real button: filled when it can be pressed, outlined and flat grey (never invisible) when it can't. */
export const ActionButton = ({ children, disabled, onClick, small, className, variant = "primary" }: { children: ReactNode; disabled?: boolean; onClick?: () => void; small?: boolean; className?: string; variant?: "primary" | "outline" | "danger" | "caution" }) => (
	<button
		type="button"
		disabled={disabled}
		onClick={onClick}
		className={cn(
			"rounded-full border font-bold whitespace-nowrap",
			small ? "px-4 py-2 text-sm" : "px-6 py-3 text-base",
			disabled ? "border-foreground/20 bg-foreground/10 text-foreground/50 cursor-not-allowed" : variant === "primary" ? "border-primary bg-primary text-primary-foreground hover:opacity-90" : variant === "danger" ? "border-foreground/40 text-foreground hover:border-down hover:bg-down/15 hover:text-down" : variant === "caution" ? "border-warn text-warn hover:bg-warn/15" : "border-foreground/40 text-foreground hover:bg-foreground/10",
			className,
		)}
	>
		{children}
	</button>
)

/** A 20 px checkbox in the portal's own style. */
export const Check = ({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) => (
	<button
		type="button"
		role="checkbox"
		aria-checked={checked}
		aria-label={label}
		disabled={disabled}
		onClick={(e) => { e.stopPropagation(); onChange(!checked) }}
		className={cn("relative grid h-[2rem] w-[2rem] shrink-0 place-items-center rounded border-2 text-[1.5rem] leading-none text-primary-foreground before:absolute before:-inset-[0.7rem] before:content-['']", checked ? "border-primary bg-primary" : "border-control bg-transparent", disabled && "opacity-30")}
	>
		{checked ? "✓" : ""}
	</button>
)

/** A pill that opens a short list: the portal's own select. */
export const OptionPill = ({ value, options, onChange, label }: { value: string; options: [string, string][]; onChange: (v: string) => void; label: string }) => {
	const [open, setOpen] = useState(false)
	const box = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!open) return
		const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
		document.addEventListener("mousedown", away); document.addEventListener("keydown", esc)
		return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc) }
	}, [open])
	const cur = options.find(([v]) => v === value)?.[1] ?? value
	return (
		<div ref={box} className="relative">
			<button type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} className="bg-foreground/10 hover:bg-foreground/20 flex items-center gap-1 rounded-full px-4 py-2 text-[1.4rem] font-bold whitespace-nowrap">
				{cur}
				<svg aria-hidden width="14" height="14" viewBox="0 0 16 16"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
			</button>
			{open ? (
				<ul role="listbox" className="bg-card border-foreground/20 absolute right-0 z-20 mt-1 min-w-[12rem] rounded-xl border p-1 shadow-xl">
					{options.map(([v, t]) => (
						<li key={v}><button type="button" role="option" aria-selected={v === value} onClick={() => { setOpen(false); onChange(v) }} className={cn("hover:bg-foreground/10 w-full rounded-lg px-3 py-1.5 text-left text-[1.4rem]", v === value && "bg-foreground/10 font-bold")}>{t}</button></li>
					))}
				</ul>
			) : null}
		</div>
	)
}

/** A daily yield, uncapped. Above 1% a day a small ⓘ explains why it is high (that figure only). */
export const DailyYield = ({ yearly, suffix }: { yearly: number | null | undefined; suffix?: string }) => (
	<>
		{formatDaily(yearly, suffix)}
		{isHighDaily(yearly) && (
			<Tooltip content={HIGH_DAILY_TIP}>
				<span tabIndex={0} role="img" aria-label={HIGH_DAILY_TIP} className="text-muted-foreground hover:text-foreground focus:text-foreground ml-1 cursor-help text-xs">ⓘ</span>
			</Tooltip>
		)}
	</>
)
