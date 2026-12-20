import { Link } from "@tanstack/react-router"
import { useMemo } from "react"
import { DataTable, Panel, Skeleton, WithTip } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, amount4, subnetName } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { earningText, siltValue } from "@silt/lib/hotkey-earnings.mjs"

export const EARN_TIP = "The last payout repeated for a day. It changes with every payout and isn’t a promise."

export type HotkeyRow = { hotkey: string; netuid: number; unit: string; uid: number; role: "validator" | "miner"; perDay: bigint; perDaySilt: bigint | null; sentence: string }

/** One row per hotkey per subnet it is registered on, with the day's estimate in the subnet token and in SILT (at the last trade's price). */
export const hotkeyRows = (list: any[], markets: any[]): HotkeyRow[] =>
	list.flatMap((h) =>
		h.subnets.map((e: any) => {
			const m = markets.find((x) => x.netuid === e.netuid) ?? { netuid: e.netuid }
			const unit = subnetName(m)
			return { hotkey: h.hotkey, netuid: e.netuid, unit, uid: e.uid, role: e.role, perDay: e.perDay, perDaySilt: siltValue(e.perDay, m.last), sentence: earningText(e, amount4(e.perDay), unit) }
		}),
	)

export const RoleWord = ({ role }: { role: "validator" | "miner" }) => <>{role === "validator" ? "Validator" : "Miner"}</>

export const Earning = ({ r }: { r: HotkeyRow }) =>
	r.perDay > 0n ? (
		<WithTip text={EARN_TIP}>
			<span className="cursor-help">≈ {amount4(r.perDay)} {r.unit} a day{r.perDaySilt !== null ? <span className="text-foreground/60"> · ≈ {amount(r.perDaySilt, { dp: 4, min: 2 })} SILT</span> : null}</span>
		</WithTip>
	) : (
		<span className="text-foreground/60">Nothing at the last payout</span>
	)

/** The connected account's hotkeys: each one it owns, on which subnets, as what, and what it earns a day. */
export const MyHotkeys = ({ address }: { address: string }) => {
	const { source, markets } = useSilt()
	const mine = useRead<any[] | null>(source?.myHotkeys ? () => source.myHotkeys(address) : null, [source, address], { every: 60_000 })
	const rows = useMemo(() => (mine.data ? hotkeyRows(mine.data, markets) : []), [mine.data, markets])
	if (!source?.myHotkeys) return null
	return (
		<div data-my-hotkeys><Panel title="My hotkeys" className="mt-4">
			{mine.loading && !mine.data ? (
				<Skeleton rows={2} />
			) : mine.data === null ? (
				<p className="text-foreground/70">Your hotkeys couldn’t be read just now. Nothing has changed; reload to try again.</p>
			) : !mine.data.length ? (
				<p className="text-foreground/70">No hotkeys yet. A hotkey is the key a miner or validator works with. Yours appear here once you register one on a subnet.</p>
			) : (
				<>
					<DataTable
						rows={rows}
						rowKey={(r: HotkeyRow) => r.hotkey + ":" + r.netuid}
						empty="Your hotkeys aren’t registered on any subnet yet."
						columns={[
							{ key: "hotkey", label: "Hotkey", cell: (r: HotkeyRow) => <Link to="/hotkey/$address" params={{ address: r.hotkey }} className="font-mono underline" title={r.hotkey}>{r.hotkey.slice(0, 6)}…{r.hotkey.slice(-4)}</Link> },
							{ key: "subnet", label: "Subnet", cell: (r: HotkeyRow) => <Link to="/subnets/$netuid" params={{ netuid: String(r.netuid) }} className="underline">{r.unit} <span className="text-foreground/60 text-xs">SN{r.netuid}</span></Link> },
							{ key: "role", label: "Role", cell: (r: HotkeyRow) => <RoleWord role={r.role} /> },
							{ key: "earn", label: "Earning a day", num: true, cell: (r: HotkeyRow) => <Earning r={r} /> },
						]}
					/>
					<p className="text-foreground/60 mt-3 text-sm">{EARN_TIP} Open a hotkey for the details.</p>
				</>
			)}
		</Panel></div>
	)
}
