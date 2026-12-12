import { Navigate } from "@tanstack/react-router"
import { Chip, DataTable, PageHead, Panel, Stat } from "@/components/silt/ui"
import { Change } from "@/components/silt/Spark"
import { useSilt } from "@/silt/SiltProvider"

// Mock-mode only: the extreme values the layout has to survive (huge amounts, a long ticker, a 12-digit price).
export const LongValuesPage = () => {
	const { pick } = useSilt()
	if (pick.mode !== "mock") return <Navigate to="/explorer" />
	const rows = [
		{ t: "ABCDEFGH", name: "A subnet whose owner chose a very long descriptive name that goes on and on", price: "0.000000012345", cap: "1,234,567,890,123.45", ch: 250000 },
		{ t: "SN9", name: "Short", price: "123,456,789.123456", cap: "9,999,999,999,999.99", ch: -0.4321 },
	]
	return (
		<section className="py-4">
			<PageHead title="Long values" sub="Mock mode only: how the layout copes with extreme values." />
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="Total value" value="123,456,789,012.34 SILT" />
				<Stat label="Last price" value="0.000000012345 SILT" />
				<Stat label="Market cap" value="9,999,999,999,999.99 SILT" />
				<Stat label="Staked" value="1,000.00 SILT" />
			</dl>
			<Panel>
				<DataTable rows={rows} rowKey={(r) => r.t} empty="" columns={[
					{ key: "t", label: "Subnet", cell: (r) => <span><b>{r.t}</b> <span className="text-foreground/60 inline-block max-w-[16rem] truncate align-bottom text-xs">{r.name}</span></span> },
					{ key: "p", label: "Price (SILT)", num: true, cell: (r) => r.price },
					{ key: "c", label: "Market cap (SILT)", num: true, cell: (r) => r.cap },
					{ key: "h", label: "24 h %", num: true, cell: (r) => <Change x={r.ch} /> },
					{ key: "s", label: "Status", cell: () => <Chip tone="ok">closed to nominations</Chip> },
				]} />
			</Panel>
		</section>
	)
}
