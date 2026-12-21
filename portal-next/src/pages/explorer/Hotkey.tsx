import { Link, useParams } from "@tanstack/react-router"
import { useMemo } from "react"
import { AddressLine, DataTable, ErrorBox, PageHead, Panel, Skeleton } from "@/components/silt/ui"
import { Earning, hotkeyRows, RoleWord } from "@/pages/portfolio/Hotkeys"
import { useRead } from "@/hooks/useSilt"
import { amount4, subnetName } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { readAddress } from "@silt/lib/address.mjs"

const pct = (f: number) => (f * 100).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + "%"

/** A hotkey: who owns it and, on each subnet it is registered on, its role, UID, share of the last payout and what it earns a day. Reads from the chain. */
export const HotkeyPage = () => {
	const { address: raw } = useParams({ from: "/app/hotkey/$address" })
	const { source, markets } = useSilt()
	const read = readAddress(raw)
	const ok = read.ok || (source?.kind === "mock" && /^5\w+$/.test(raw))
	const address = read.ok ? read.account : raw
	const h = useRead<any | null>(ok && source?.hotkeyEarnings ? () => source.hotkeyEarnings(address) : null, [source, address], { every: 60_000 })
	const rows = useMemo(() => (h.data ? hotkeyRows([h.data], markets) : []), [h.data, markets])
	if (!ok) return <section className="py-4"><PageHead title="Hotkey" /><ErrorBox>That isn’t a Silt address. Silt addresses start with 5.</ErrorBox></section>
	return (
		<section className="py-4">
			<PageHead title="Hotkey" sub={<AddressLine address={address} />} />
			{h.loading && !h.data ? <Panel><Skeleton rows={3} /></Panel> : h.data === null ? <ErrorBox>This hotkey couldn’t be read just now. Reload to try again.</ErrorBox> : (
				<>
					<p className="text-foreground/70 mb-4">{h.data.owner ? <>Owned by <Link to="/account/$address" params={{ address: h.data.owner }} className="underline" title={h.data.owner}>{h.data.owner.slice(0, 6)}…{h.data.owner.slice(-4)}</Link>.</> : "No account owns this hotkey yet."}</p>
					<Panel title="Subnets">
						<DataTable
							rows={rows}
							rowKey={(r) => String(r.netuid)}
							empty="This hotkey isn’t registered on any subnet."
							columns={[
								{ key: "subnet", label: "Subnet", cell: (r) => <Link to="/subnets/$netuid" params={{ netuid: String(r.netuid) }} className="underline">{r.unit} <span className="text-foreground/60 text-xs">SN{r.netuid}</span></Link> },
								{ key: "role", label: "Role", cell: (r) => <RoleWord role={r.role} /> },
								{ key: "uid", label: "UID", num: true, hideOnPhone: true, cell: (r) => String(r.uid) },
								{ key: "earn", label: "Earning a day", num: true, cell: (r) => <Earning r={r} /> },
							]}
						/>
						<ul className="mt-4 space-y-3">
							{h.data.subnets.map((e: any) => {
								const unit = subnetName(markets.find((m: any) => m.netuid === e.netuid) ?? { netuid: e.netuid })
								const r = rows.find((x) => x.netuid === e.netuid)!
								return (
									<li key={e.netuid} className="border-foreground/10 rounded-lg border p-3 text-[1.5rem]" data-hotkey-subnet={e.netuid}>
										<p className="font-bold">{unit} <span className="text-foreground/60 text-sm font-normal">SN{e.netuid}</span></p>
										<p className="mt-1">{r.sentence}</p>
										<dl className="text-foreground/70 mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[1.4rem] sm:grid-cols-4">
											<div><dt>{e.role === "validator" ? "Share of validator rewards" : "Share of miner rewards"}</dt><dd className="text-foreground">{pct(e.role === "validator" ? e.dividends : e.incentive)}</dd></div>
											<div><dt>Paid at the last payout</dt><dd className="text-foreground">{amount4(e.perPayout)} {unit}</dd></div>
											<div><dt>Payout every</dt><dd className="text-foreground">{e.tempo} blocks</dd></div>
											<div><dt>Staked on it</dt><dd className="text-foreground">{amount4(e.staked)} {unit}</dd></div>
										</dl>
									</li>
								)
							})}
						</ul>
						<p className="text-foreground/60 mt-3 text-sm">The last payout repeated for a day. It changes with every payout and isn’t a promise.</p>
					</Panel>
				</>
			)}
		</section>
	)
}
export default HotkeyPage
