import { Link, useParams } from "@tanstack/react-router"
import { useRead } from "@/hooks/useSilt"
import { useState } from "react"
import { AccountLink, BlockLink, Chip, AddressLine, Skeleton, DataTable, Empty, ErrorBox, PageHead, Panel, Stat } from "@/components/silt/ui"
import { amount, compact, formatRate, rateTooHigh, RATE_TOO_HIGH, yearlyRate } from "@/lib/format"
import { validatorName } from "@/pages/validators/Validators"
import { useSilt } from "@/silt/SiltProvider"

export const ValidatorPage = () => {
	const [allNoms, setAllNoms] = useState(false)
	const { stash } = useParams({ from: "/app/validator/$stash" })
	const { source } = useSilt()
	const r = useRead<any>(source?.validator ? () => source.validator(stash) : null, [source, stash])
	if (r.loading) return <Panel><Skeleton rows={8} /></Panel>
	if (r.error) return <ErrorBox>Couldn’t read this validator: {r.error}</ErrorBox>
	const v = r.data
	if (!v)
		return (
			<section className="py-4">
				<PageHead title="Validator" sub={<span className="font-mono text-sm break-all">{stash}</span>} />
				<p>This address isn’t a validator on this chain.</p>
				<p className="mt-2"><Link to="/account/$address" params={{ address: stash }} className="underline">Open it as an account</Link> · <Link to="/validators" className="underline">All validators</Link></p>
			</section>
		)
	const rate = yearlyRate(v.rewardPerDay, v.totalStaked, v.commission)
	const nominated = v.nominatorStakes.reduce((s: bigint, x: any) => s + x.bonded, 0n)
	const id = v.identity
	return (
		<section className="py-4">
			<p className="mb-3 text-sm"><Link to="/validators" className="text-foreground/60 hover:underline">← All validators</Link></p>
			<PageHead
				title={validatorName(v)}
				sub={<span><AddressLine address={v.stash} /> <Chip tone={v.blocked ? "warn" : v.active ? "ok" : "neutral"}>{v.blocked ? "closed to nominations" : v.active ? "active" : "waiting"}</Chip> <Link to="/account/$address" params={{ address: v.stash }} className="font-sans text-sm underline">Account</Link></span>}
			/>
			<p className="mb-4"><Link to="/stake" search={{ validator: v.stash }} className={"rounded-full px-6 py-3 text-base font-bold " + (v.blocked ? "border-foreground/20 text-foreground/50 pointer-events-none border" : "bg-primary text-primary-foreground")} aria-disabled={v.blocked}>Stake with this validator</Link>{v.blocked ? <span className="text-foreground/60 ml-3 text-sm">It isn’t taking new stake right now.</span> : null}</p>
			{id && (id.description || id.url) ? (
				<p className="text-foreground/70 mb-4">{id.description || ""} {id.url && /^https:\/\//.test(id.url) ? <a className="underline" href={id.url} rel="noopener nofollow" target="_blank">{id.url.replace(/^https:\/\//, "")} ↗</a> : null}</p>
			) : null}
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="Total backing" value={compact(v.backing) + " SILT"} />
				<Stat label="Self-stake" value={compact(v.selfStake) + " SILT"} />
				<Stat label="Commission" value={(v.commission * 100).toFixed((v.commission * 100) % 1 ? 1 : 0) + "%"} />
				<Stat label="Network avg. return" tip="The network’s average yearly return after this validator’s commission, at today’s numbers. It is not what this validator pays: rewards follow the blocks a validator makes, not its stake, so a validator with more backing pays less per staked SILT. A waiting validator earns nothing this daily reward round. On the testnet the stakes are tiny, so this is not a forecast." value={v.active ? formatRate(rate) : "—"} note={v.active ? (rateTooHigh(rate) ? RATE_TOO_HIGH : "testnet figure") : "shown once active"} />
			</dl>
			<div className="grid items-start gap-4 lg:grid-cols-2">
				<Panel title={`Stakers (${v.nominatorStakes.length})`} right={<span className="text-foreground/60 text-sm">{compact(nominated)} SILT</span>}>
					<p className="text-foreground/60 mb-2 text-sm">Accounts backing this validator now. Stake counts from the next round’s snapshot.</p>
					<DataTable rows={allNoms ? v.nominatorStakes : v.nominatorStakes.slice(0, 10)} rowKey={(x: any) => x.who} empty="No people who stake yet." columns={[
						{ key: "who", label: "Account", cell: (x: any) => <AccountLink address={x.who} /> },
						{ key: "b", label: "Staked (SILT)", num: true, sort: (x: any) => Number(x.bonded), cell: (x: any) => amount(x.bonded, { dp: 2, min: 2 }) },
					]} defaultSort={{ key: "b", dir: -1 }} />
					{v.nominatorStakes.length > 10 ? <button type="button" className="mt-3 underline" onClick={() => setAllNoms((a) => !a)}>{allNoms ? "Show fewer" : `Show all ${v.nominatorStakes.length}`}</button> : null}
				</Panel>
				<Panel title="Reward points">
					<p className="text-foreground/60 mb-2 text-sm">Points decide each validator’s part of an round’s rewards: mostly one point set per block it makes.</p>
					<DataTable rows={v.history} rowKey={(x: any) => String(x.era)} empty="No daily reward rounds yet." columns={[
						{ key: "e", label: "Round", cell: (x: any) => String(x.era) + (x.era === v.era.index ? " (now)" : "") },
						{ key: "p", label: "Points", num: true, cell: (x: any) => (x.points ? x.points.toLocaleString("en-US") : "—") },
						{ key: "s", label: "Share of round", num: true, cell: (x: any) => (x.total ? ((x.points / x.total) * 100).toFixed(1) + "%" : "—") },
					]} />
				</Panel>
			</div>
			<Panel className="mt-4" title="Rewards paid to the validator">
				{v.rewards === null ? <Empty>Reward history appears when the indexer is running.</Empty> : (
					<DataTable rows={v.rewards} rowKey={(x: any) => String(x.era)} empty="No rewards paid yet: rewards are paid per daily reward round (24 hours), after the round ends." columns={[
						{ key: "e", label: "Round", cell: (x: any) => String(x.era) },
						{ key: "r", label: "Reward (SILT)", num: true, cell: (x: any) => <span className="text-up">+{amount(x.reward)}</span> },
						{ key: "b", label: "Paid in", num: true, cell: (x: any) => (x.block ? <BlockLink n={x.block} /> : "—") },
					]} />
				)}
			</Panel>
		</section>
	)
}
