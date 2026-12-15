import { Link, useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { AddressText, Chip, DataTable, Skeleton, ErrorBox, PageHead, Panel, Stat, Tabs, WithTip } from "@/components/silt/ui"
import { amount, compact, duration, formatDaily, yearlyRate } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { shortSilt, siltNow } from "@/silt/siltForm"

/** The on-chain name, or the Silt address (silt_… once known) when the validator has set none. */
export const validatorName = (v: any) => v?.name || shortSilt(siltNow(v?.stash) ?? v?.stash ?? "")

export const ValidatorsPage = () => {
	const { source } = useSilt()
	const nav = useNavigate()
	const [info, setInfo] = useState<any | null>(null)
	const [failed, setFailed] = useState(false)
	const [list, setList] = useState("all")
	// Waiting validators show by default while there are few of them (a handful of named testnet validators); many collapse.
	const [waitingToggled, setWaitingToggled] = useState<boolean | null>(null)
	useEffect(() => {
		if (!source?.staking) return
		let dead = false
		const load = () => source.staking().then((x: any) => !dead && (setInfo(x), setFailed(false)), () => !dead && setFailed(true))
		load()
		const t = setInterval(load, 30_000)
		return () => { dead = true; clearInterval(t) }
	}, [source])

	const active = info?.validators.filter((v: any) => v.active) ?? []
	const left = info?.era.startMs ? info.era.startMs + info.era.lengthMs - Date.now() : null
	const waitingCount = (info?.validators?.length ?? 0) - active.length
	const showWaiting = waitingToggled ?? waitingCount <= 12
	const rows = (info?.validators ?? []).filter((v: any) => (list === "all" ? showWaiting || v.active : (list === "active") === v.active)).map((v: any, i: number) => ({ ...v, rank: i + 1 }))
	const rate = (v: any) => yearlyRate(info.rewardPerDay, info.totalStaked, v.commission)
	const share = (v: any) => (v.active && info.totalStaked > 0n ? Number((v.backing * 10000n) / info.totalStaked) / 100 : null)
	return (
		<section className="py-4">
			<PageHead
				title="Validators"
				sub="The validators that make Silt’s blocks. Stake SILT behind them to share the rewards; people who stake are never slashed."
				right={info ? <Tabs label="Show" value={list} onChange={setList} options={[["all", `All (${info.validators.length})`], ["active", `Active (${active.length})`], ["waiting", `Waiting (${info.validators.length - active.length})`]]} /> : null}
			/>
			{failed && !info ? <ErrorBox>Couldn’t read the validators from the chain. Reload to try again.</ErrorBox> : null}
			{info ? (
				<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
					<Stat label="Active validators" value={`${active.length} of ${info.validatorCount}`} />
					<Stat label="Waiting" value={String(info.validators.length - active.length)} />
					<Stat label="Total staked" value={amount(info.totalStaked, { dp: 2, min: 2 }) + " SILT"} />
					<Stat label="Round" value={String(info.era.index)} note={left !== null ? "Next reward round in " + duration(left) : null} />
				</dl>
			) : null}
			<Panel>
				{!info ? (
					failed ? <p className="text-foreground/60 py-8 text-center">Couldn’t load validators.</p> : <Skeleton rows={7} />
				) : (
					<DataTable
						rows={rows}
						rowKey={(v: any) => v.stash}
						empty="No validators here."
						defaultSort={{ key: "rank", dir: 1 }}
						onRowClick={(v: any) => nav({ to: "/validator/$stash", params: { stash: v.stash } })}
						columns={[
							{ key: "rank", label: "#", hideOnPhone: true, sort: (v: any) => v.rank, cell: (v: any) => <span className="text-foreground/60">{v.rank}</span> },
							{ key: "name", label: "Validator", sort: (v: any) => validatorName(v).toLowerCase(), cell: (v: any) => (
								<Link to="/validator/$stash" params={{ stash: v.stash }} className="hover:underline">
									<b className={"block truncate " + (v.name ? "" : "text-foreground/80 font-normal")}>{v.name || <AddressText address={v.stash} />}</b>
									{v.name ? <div className="text-foreground/60 truncate font-mono text-xs"><AddressText address={v.stash} /></div> : null}
								</Link>
							) },
							{ key: "status", label: "Status", cell: (v: any) => <Chip tone={v.blocked ? "warn" : v.active ? "ok" : "neutral"}>{v.blocked ? "closed to nominations" : v.active ? "active" : "waiting"}</Chip> },
							{ key: "share", label: "Share", num: true, sort: (v: any) => share(v) ?? -1, cell: (v: any) => (share(v) === null ? "—" : share(v)!.toFixed(2) + "%") },
							{ key: "backing", label: "Total backing (SILT)", num: true, sort: (v: any) => Number(v.backing), cell: (v: any) => compact(v.backing) },
							{ key: "noms", label: "Stakers", num: true, hideOnPhone: true, sort: (v: any) => (v.active ? v.nominators ?? 0 : null), cell: (v: any) => (v.active ? (v.nominators ?? 0).toLocaleString("en-US") : <WithTip text="Counted once the validator is active (from the round’s exposure). Its page lists everyone backing it now."><span>—</span></WithTip>) },
							{ key: "self", label: "Self-stake", num: true, hideOnPhone: true, sort: (v: any) => Number(v.selfStake), cell: (v: any) => compact(v.selfStake) },
							{ key: "commission", label: "Commission", num: true, sort: (v: any) => v.commission, cell: (v: any) => (v.commission * 100).toFixed((v.commission * 100) % 1 ? 1 : 0) + "%" },
							{ key: "points", label: "Reward points", num: true, hideOnPhone: true, sort: (v: any) => v.points, cell: (v: any) => (v.points ? v.points.toLocaleString("en-US") : "—") },
							{ key: "rate", label: "Network avg. return", num: true, sort: (v: any) => (v.active ? rate(v) : null), cell: (v: any) => (v.active ? <span className="text-up">{formatDaily(rate(v))}</span> : <WithTip text="Shown once the validator is active."><span className="text-foreground/50">—</span></WithTip>) },
						]}
					/>
				)}
				{info && list === "all" && info.validators.length > active.length ? <button type="button" className="mt-3 underline" onClick={() => setWaitingToggled(!showWaiting)}>{showWaiting ? "Hide waiting validators" : `Show ${info.validators.length - active.length} waiting validators`}</button> : null}
			</Panel>
			<p className="text-foreground/60 mt-3 text-sm">Share = this validator’s backing as a part of all active backing. Reward points: blocks made and other work this daily reward round, which decide each validator’s part of the round’s rewards. Network avg. return is the network’s average daily return after this validator’s commission, not what this validator pays: rewards follow the blocks a validator makes, so a validator with more backing pays less per staked SILT.</p>
		</section>
	)
}
