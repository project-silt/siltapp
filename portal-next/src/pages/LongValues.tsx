import { Navigate } from "@tanstack/react-router"
import { Amt, Chip, DataTable, PageHead, Panel, Stat } from "@/components/silt/ui"
import { price } from "@/lib/format"
import { Change } from "@/components/silt/Spark"
import { useSilt } from "@/silt/SiltProvider"

// Mock-mode only: the extreme values the layout has to survive (huge amounts, a long ticker, a 12-digit price).
export const LongValuesPage = () => {
	const { pick } = useSilt()
	if (pick.mode !== "mock") return <Navigate to="/explorer" />
	const G = 1_000_000_000n
	const rows = [
		{ t: "ABCDEFGH", name: "A subnet whose owner chose a very long descriptive name that goes on and on", p: { n: 12345, d: 1_000_000_000_000 }, cap: 9_999_999_999_999n * G, ch: 250000 },
		{ t: "SN9", name: "Short", p: { n: 123_456_789_123_456, d: 1_000_000 }, cap: 123_456_789_012n * G, ch: -0.4321 },
	]
	return (
		<section className="py-4">
			<PageHead title="Long values" sub="Mock mode only: how the layout copes with extreme values." />
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="Total value" value={<Amt g={123_456_789_012n * G + 340_000_000n} unit="SILT" />} />
				<Stat label="Last price" value={price(rows[0]!.p) + " SILT"} />
				<Stat label="Market cap" value={<Amt g={rows[0]!.cap} unit="SILT" />} />
				<Stat label="Staked" value="1,000.00 SILT" />
			</dl>
			<Panel>
				<DataTable rows={rows} rowKey={(r) => r.t} empty="" columns={[
					{ key: "t", label: "Subnet", cell: (r) => <span><b>{r.t}</b> <span className="text-foreground/60 inline-block max-w-[16rem] truncate align-bottom text-xs">{r.name}</span></span> },
					{ key: "p", label: "Price (SILT)", num: true, cell: (r) => price(r.p) },
					{ key: "c", label: "Market cap (SILT)", num: true, cell: (r) => <Amt g={r.cap} /> },
					{ key: "h", label: "24 h %", num: true, cell: (r) => <Change x={r.ch} /> },
					{ key: "s", label: "Status", cell: () => <Chip tone="warn">closed to nominations</Chip> },
				]} />
			</Panel>
		</section>
	)
}
