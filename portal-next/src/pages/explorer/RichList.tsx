import { useState } from "react"
import { AccountLink, DataTable, ErrorBox, PageHead, Panel, Skeleton, Stat, Tip } from "@/components/silt/ui"
import { ExplorerTabs } from "@/components/silt/ExplorerTabs"
import { useRead } from "@/hooks/useSilt"
import { amount } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"

// The accounts holding the most SILT, read from the chain's own account records.
export const RichListPage = () => {
	const { source } = useSilt()
	const rl = useRead<any>(source?.richList ? () => source.richList() : null, [source])
	const data = rl.data
	const [shown, setShown] = useState(50)
	const issued = Number(data?.issuance ?? 0n)
	const top = (n: number) => (data?.rows ?? []).slice(0, n).reduce((a: number, r: any) => a + Number(r.total), 0)
	let run = 0
	const all = (data?.rows ?? []).map((r: any, i: number) => ({ ...r, rank: i + 1, cum: (run += Number(r.total)) }))
	const rows = all.slice(0, shown)
	return (
		<section className="py-4">
			<PageHead title="SILT rich list" sub="The accounts holding the most SILT, with each one's share of everything issued." />
			<ExplorerTabs current="/holders" />
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="SILT issued" tip="All the SILT that exists." value={data ? amount(data.issuance, { dp: 0 }) : "…"} note="SILT" />
				<Stat label="Accounts" tip="Accounts that hold any SILT." value={data ? data.accounts.toLocaleString("en-US") : "…"} note="funded accounts" />
				<Stat label="Top 10 hold" tip="The share of all issued SILT held by the ten biggest accounts." value={data && issued ? ((top(10) / issued) * 100).toFixed(1) + "%" : "…"} note="of all SILT" />
				<Stat label="Top 100 hold" tip="The share of all issued SILT held by the hundred biggest accounts." value={data && issued ? ((top(100) / issued) * 100).toFixed(1) + "%" : "…"} note="of all SILT" />
			</dl>
			{rl.error ? <ErrorBox>The rich list couldn’t be read right now. Reload to try again.</ErrorBox> : null}
			<Panel>
				{rl.loading || (!data && !rl.error) ? <Skeleton rows={12} /> : data ? (
					<DataTable
						rows={rows}
						rowKey={(r: any) => r.address}
						empty="No accounts."
						defaultSort={{ key: "total", dir: -1 }}
						columns={[
							{ key: "rank", label: "#", num: true, sort: (r: any) => r.rank, cell: (r: any) => r.rank },
							{ key: "address", label: "Account", cell: (r: any) => <AccountLink address={r.address} /> },
							{ key: "free", label: <Tip label="Free (SILT)" text="Spendable now." />, num: true, hideOnPhone: true, sort: (r: any) => Number(r.free), cell: (r: any) => amount(r.free, { dp: 2, min: 2 }) },
							{ key: "locked", label: <Tip label="Locked (SILT)" text="Reserved or staked: counted in the total but not spendable." />, num: true, hideOnPhone: true, sort: (r: any) => Number(r.reserved), cell: (r: any) => amount(r.reserved, { dp: 2, min: 2 }) },
							{ key: "total", label: "Total (SILT)", num: true, sort: (r: any) => Number(r.total), cell: (r: any) => amount(r.total, { dp: 2, min: 2 }) },
							{ key: "share", label: "Share", num: true, sort: (r: any) => Number(r.total), cell: (r: any) => (issued ? ((Number(r.total) / issued) * 100).toFixed(2) + "%" : "—") },
							{ key: "cum", label: <Tip label="Running share" text="The share held by this account and every bigger one above it." />, num: true, hideOnPhone: true, sort: (r: any) => r.rank, cell: (r: any) => (issued ? ((r.cum / issued) * 100).toFixed(2) + "%" : "—") },
						]}
					/>
				) : null}
			</Panel>
			{data && shown < all.length ? <div className="mt-4 text-center"><button type="button" onClick={() => setShown(shown + 50)} className="border-foreground/40 rounded-full border px-6 py-2 text-[1.4rem] font-bold">Show 50 more ({all.length - shown} left)</button></div> : null}
		</section>
	)
}
