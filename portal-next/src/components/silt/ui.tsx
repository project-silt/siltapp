// Small building blocks in Talisman Portal's look (Tailwind tokens from its theme).
import { Link } from "@tanstack/react-router"
import { type ReactNode, useState } from "react"
import { ago, shortAddress, utc } from "@/lib/format"
import { cn } from "@/util/cn"

export const PageHead = ({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) => (
	<div className="mb-6 flex flex-wrap items-end justify-between gap-4">
		<div>
			<h1 className="font-surtexpanded text-3xl font-bold">{title}</h1>
			{sub ? <p className="text-foreground/60 mt-1">{sub}</p> : null}
		</div>
		{right}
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

export const Tip = ({ label, text }: { label: ReactNode; text: string }) => (
	<span title={text} tabIndex={0} className="decoration-foreground/40 cursor-help underline decoration-dotted underline-offset-4">
		{label}
	</span>
)

export const Stat = ({ label, tip, value, note }: { label: string; tip?: string; value: ReactNode; note?: ReactNode }) => (
	<div className="bg-card border-foreground/10 rounded-lg border p-4">
		<dt className="text-foreground/60 text-sm">{tip ? <Tip label={label} text={tip} /> : label}</dt>
		<dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
		{note ? <p className="text-foreground/60 mt-1 text-xs">{note}</p> : null}
	</div>
)

export const Chip = ({ tone = "neutral", children, title }: { tone?: "ok" | "bad" | "neutral"; children: ReactNode; title?: string }) => (
	<span
		title={title}
		className={cn(
			"inline-block rounded-full px-2 py-0.5 text-xs font-bold",
			tone === "ok" && "bg-[#21C91D]/15 text-[#21C91D]",
			tone === "bad" && "bg-[#F34A4A]/15 text-[#F34A4A]",
			tone === "neutral" && "bg-foreground/10 text-foreground/70",
		)}
	>
		{children}
	</span>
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
				className={cn("whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-bold", v === value ? "bg-primary text-black" : "text-foreground/60 hover:text-foreground")}
			>
				{text}
			</button>
		))}
	</div>
)

export const CopyButton = ({ text }: { text: string }) => {
	const [done, setDone] = useState<string | null>(null)
	return (
		<button
			type="button"
			title="Copy to clipboard"
			className="text-foreground/60 hover:text-foreground text-xs underline"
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
			{done ?? "Copy"}
		</button>
	)
}

const linkCls = "text-primary hover:underline tabular-nums"
export const BlockLink = ({ n }: { n: number }) => (
	<Link to="/block/$id" params={{ id: String(n) }} className={linkCls}>
		#{n.toLocaleString("en-US")}
	</Link>
)
export const TxLink = ({ hash }: { hash: string }) => (
	<Link to="/tx/$hash" params={{ hash }} className={cn(linkCls, "font-mono text-sm")}>
		{hash.slice(0, 10)}…{hash.slice(-6)}
	</Link>
)
export const AccountLink = ({ address, label }: { address: string; label?: string }) => (
	<Link to="/account/$address" params={{ address }} className={cn(linkCls, "font-mono text-sm")} title={address}>
		{label ?? shortAddress(address)}
	</Link>
)
export const When = ({ ms }: { ms: number | null | undefined }) => (
	<span className="text-foreground/60" title={utc(ms)}>
		{ago(ms)}
	</span>
)

export const Kv = ({ rows }: { rows: [string, ReactNode][] }) => (
	<dl className="divide-foreground/10 divide-y">
		{rows.map(([k, v]) => (
			<div key={k} className="grid gap-1 py-2.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
				<dt className="text-foreground/60 text-sm">{k}</dt>
				<dd className="min-w-0 break-words">{v}</dd>
			</div>
		))}
	</dl>
)

export const Empty = ({ children }: { children: ReactNode }) => <p className="text-foreground/60 py-6 text-center">{children}</p>
export const ErrorBox = ({ children }: { children: ReactNode }) => (
	<div role="alert" className="border-[#F34A4A]/40 bg-[#F34A4A]/10 rounded-lg border p-4">
		{children}
	</div>
)

export type Column<R> = { key: string; label: ReactNode; cell: (r: R) => ReactNode; num?: boolean; hideOnPhone?: boolean }
/** A table that scrolls sideways on a phone instead of squeezing; columns can be hidden on phones. */
export function DataTable<R>({ rows, columns, empty, rowKey }: { rows: R[]; columns: Column<R>[]; empty: ReactNode; rowKey: (r: R, i: number) => string }) {
	if (!rows.length) return <Empty>{empty}</Empty>
	return (
		<div className="-mx-4 overflow-x-auto px-4">
			<table className="w-full text-left text-sm">
				<thead>
					<tr className="text-foreground/60 border-foreground/10 border-b">
						{columns.map((c) => (
							<th key={c.key} className={cn("whitespace-nowrap py-2 pr-4 font-normal", c.num && "text-right", c.hideOnPhone && "hidden md:table-cell")}>
								{c.label}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map((r, i) => (
						<tr key={rowKey(r, i)} className="border-foreground/5 border-b last:border-0">
							{columns.map((c) => (
								<td key={c.key} className={cn("py-2.5 pr-4 align-top", c.num && "text-right tabular-nums", c.hideOnPhone && "hidden md:table-cell")}>
									{c.cell(r)}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}
