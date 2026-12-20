import { Link, useNavigate, useSearch } from "@tanstack/react-router"
import { useRef } from "react"
import { ExplorerTabs } from "@/components/silt/ExplorerTabs"
import { RoleIcons, RoleLegend } from "@/components/silt/Roles"
import { SearchBox } from "@/components/silt/SearchBox"
import { AccountLink, AddressCopy, DataTable, Empty, ErrorBox, PageHead, Panel, ReadNote, Skeleton, Stat, Tip } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, compact } from "@/lib/format"
import { shownHeight, useHeightOffset } from "@/lib/heights"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

/** "Updated 4 min ago": the indexer reads the chain every few minutes, so the age is what matters. */
export const updatedAgo = (at: number, now = Date.now()) => {
	const m = Math.floor(Math.max(0, now - at) / 60_000)
	if (m < 1) return "Updated just now"
	if (m < 60) return `Updated ${m} min ago`
	const h = Math.floor(m / 60)
	return `Updated ${h} h ago`
}
const share = (bp: number) => (bp === 0 ? "0%" : bp < 1 ? "<0.01%" : (bp / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%")
const g = (v: bigint) => amount(v, { dp: 2, min: 2 })

/** Every account that holds SILT, largest first. The list comes from the indexer (it reads the chain every few minutes), 50 a page. */
export const AccountsPage = () => {
	const { source } = useSilt()
	const offset = useHeightOffset()
	const search = useSearch({ strict: false }) as { page?: number }
	const page = search.page ?? 1
	const nav = useNavigate()
	const want = useRef(page)
	want.current = page
	// The page number asks for a fresh read without clearing what is on screen, so the rows stay until the next page arrives.
	const list = useRead<any>(source?.accounts ? () => source.accounts(want.current) : null, [source], { every: 60_000, refreshOn: page })
	const d = list.data
	const go = (p: number) => nav({ to: "/accounts", search: { page: p } as never })
	const loadingPage = !!d && d.page !== page

	return (
		<section className="py-4">
			<PageHead title="Accounts" sub="Every account that holds SILT, largest first. Subnet tokens aren’t counted, so the order is easy to compare." />
			<ExplorerTabs current="/accounts" />
			{source && !source.accounts ? <ErrorBox>This network has no accounts list.</ErrorBox> : null}
			<dl className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
				<Stat label="Accounts" tip="Accounts that hold any SILT: free, staked, unlocking or reserved." value={d ? d.accounts.toLocaleString("en-US") : list.error || d === null ? "—" : undefined} />
				<Stat label="Holding 1 SILT or more" tip="Accounts whose total is at least 1 SILT." value={d ? d.holders.toLocaleString("en-US") : list.error || d === null ? "—" : undefined} />
				<Stat label="SILT issued" tip="All the SILT that exists." value={d ? <>{compact(d.issuance)}<span className="text-foreground/60 text-sm font-normal"> SILT</span></> : list.error || d === null ? "—" : undefined} />
			</dl>
			<ReadNote read={list} className="mb-2" />
			<Panel title="Accounts by total SILT" right={d ? <span className="text-foreground/60 text-sm">{updatedAgo(d.updatedAt)}{typeof d.block === "number" ? ` · as of block #${shownHeight(d.block, offset).toLocaleString("en-US")}` : ""}</span> : undefined}>
				<div className="mb-3 max-w-xl"><SearchBox /></div>
				<RoleLegend className="mb-3" />
				{!d && list.error ? (
					<ErrorBox onRetry={list.retry}>Couldn’t read the accounts list after several tries.</ErrorBox>
				) : !d && list.loading ? (
					<Skeleton rows={10} rowClass="h-[3.6rem]" />
				) : (
					<div className={cn(loadingPage && "opacity-60 transition-opacity")} aria-busy={loadingPage}>
						{d === null || (d && !d.rows) ? <Empty>The accounts list appears when the indexer is running.</Empty> : (
							<DataTable
								rows={d.rows}
								rowKey={(r: any) => r.address}
								empty={<Empty>No accounts on this page.</Empty>}
								columns={[
									{ key: "rank", label: "Rank", num: true, cell: (r: any) => String(r.rank) },
									{ key: "account", label: <Tip label="Account" text="The icons show only what the chain itself says the account is: a validator, the owner of a subnet, a validator or miner on a subnet, or the stewards. Nothing else is named." />, cell: (r: any) => <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5"><AccountLink address={r.address} /><AddressCopy address={r.address} /><RoleIcons roles={r.roles} className="ml-1" /></span> },
									{ key: "total", label: <Tip label="Total" text="Free + staked + unlocking + reserved SILT. Unstaked SILT that is still unlocking counts here, though it has no column of its own." />, num: true, cell: (r: any) => <b>{g(r.total)}</b> },
									{ key: "free", label: <Tip label="Free" text="SILT the account can spend right now." />, num: true, hideOnPhone: true, cell: (r: any) => g(r.free) },
									{ key: "staked", label: <Tip label="Staked" text="SILT locked behind validators to earn rewards." />, num: true, hideOnPhone: true, cell: (r: any) => g(r.staked) },
									{ key: "reserved", label: <Tip label="Reserved" text="SILT the chain holds while orders are open: the money set aside for buy orders plus a 0.01 SILT deposit on each order. It comes back when an order fills or is cancelled." />, num: true, hideOnPhone: true, cell: (r: any) => g(r.reserved) },
									{ key: "share", label: <Tip label="Share" text="This account’s total as a share of all the SILT issued." />, num: true, hideOnPhone: true, cell: (r: any) => share(r.shareBp) },
								]}
							/>
						)}
						{d && d.rows ? (
							<nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-3 text-sm">
								<button type="button" className="underline underline-offset-4 disabled:no-underline disabled:opacity-40" disabled={page <= 1} onClick={() => go(page - 1)}>← Previous</button>
								<span className="text-foreground/60 tabular-nums">Page {page} of {d.pages}</span>
								<button type="button" className="underline underline-offset-4 disabled:no-underline disabled:opacity-40" disabled={page >= d.pages} onClick={() => go(page + 1)}>Next →</button>
							</nav>
						) : null}
					</div>
				)}
			</Panel>
			<p className="text-foreground/60 mt-3 text-sm">The list is read from the chain every few minutes, so it can be a little behind. Open an account to see it live. <Link to="/explorer" className="underline">Back to the Explorer</Link></p>
		</section>
	)
}
export default AccountsPage
