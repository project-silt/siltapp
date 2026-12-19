import { useMemo } from "react"
import { AddressText, DailyYield, DataTable, Panel, Skeleton } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { useSilt } from "@/silt/SiltProvider"

export const YIELD_TIP = "What staking here paid in a day at the subnet’s last payout, after the validator’s take. It is paid in the subnet’s token, changes with every payout and isn’t a promise."

/** Every subnet's validators with their daily yield (a fraction), best first: Map netuid → [{ hotkey, rate }]. Null until read or when the source can't. */
export const useValidatorYields = () => {
	const { source } = useSilt()
	return useRead<Map<number, { hotkey: string; rate: number }[]>>(source?.validatorYields ? () => source.validatorYields() : null, [source], { every: 60_000 })
}

/** The validators of one subnet and what staking with each paid per day at the subnet's last payout. */
export const ValidatorYields = ({ netuid, unit }: { netuid: number; unit: string }) => {
	const y = useValidatorYields()
	const rows = useMemo(() => (y.data?.get(netuid) ?? []).map((r) => ({ ...r, yearly: r.rate * 365 })), [y.data, netuid])
	return (
		<Panel title={`Daily yield per validator (${unit})`} className="mt-4 min-w-0">
			{y.loading && !y.data ? (
				<Skeleton rows={3} rowClass="h-[4rem]" />
			) : (
				<DataTable
					rows={rows}
					rowKey={(r: any) => r.hotkey}
					empty="No validator was paid at this subnet’s last payout."
					defaultSort={{ key: "rate", dir: -1 }}
					columns={[
						{ key: "validator", label: "Validator", sort: (r: any) => r.hotkey, cell: (r: any) => <AddressText address={r.hotkey} /> },
						{ key: "rate", label: "Daily yield", num: true, sort: (r: any) => r.rate, cell: (r: any) => <span className="text-up"><DailyYield yearly={r.yearly} /></span> },
					]}
				/>
			)}
			<p className="text-foreground/60 mt-3 text-[1.3rem]">{YIELD_TIP}</p>
		</Panel>
	)
}
