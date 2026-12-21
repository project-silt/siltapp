import { Link, useSearch } from "@tanstack/react-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { DailyYield, ActionButton, OneValidatorNote, AddressText, Check, Chip, DataTable, Empty, ErrorBox, FaucetLink, inputCls, PageHead, Panel, ReadNote, Skeleton, Stat, Tabs, Tip, WithTip } from "@/components/silt/ui"
import { amount, compact, duration, shortAddress, yearlyRate } from "@/lib/format"
import { validatorName } from "@/pages/validators/Validators"
import { AUTO_PICK_RULE, autoPick } from "./autoPick"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { amountReturn, avgCommission as avgCommissionOf } from "@silt/lib/return-now.mjs"
import { useRead } from "@/hooks/useSilt"
import { RewardsChoice } from "@/components/silt/RewardsChoice"
import { firstRewardNote, RESTAKE_NOTE, stakedNote, UNSTAKE_NOTE } from "@/lib/rounds"
import { cn } from "@/util/cn"
import { GRAIN, parseAmount } from "@silt/lib/units.mjs"
import { formatAmount } from "@silt/lib/units.mjs"

const FEE_HINT = 3_100_000n
const a4 = (x: bigint) => amount(x, { dp: 4, min: 4 })
const RATE_NOTE = "High right now because Silt pays a fixed ~7,200 SILT a day to stakers while little SILT is staked, the way early Bitcoin paid 50 BTC a block. It falls as more SILT is staked."

// Stake SILT behind validators: pick validators, stake, unstake, rewards per era. Same calls as the current portal
// (Staking.bond / bond_extra / nominate / unbond / chill / set_payee / withdraw_unbonded / payout_stakers).
const sameSet = (a: string[], b: Set<string>) => a.length === b.size && a.every((x) => b.has(x))

export const StakePage = () => {
	const { source, account: a, walletState: w, wallet, error: netError } = useSilt()
	const { send, state, busy, clear, say } = useSendTx() // busy: a request is open in Silt Wallet, so every button that sends is locked
	const [list, setList] = useState("active")
	const [selected, setSelected] = useState<Set<string>>(new Set())
	const [mode, setMode] = useState("stake")
	const [text, setText] = useState("")
	const [showNames, setShowNames] = useState(false) // the names behind "Validators: 7 chosen for you"
	const [choosing, setChoosing] = useState(false) // the validator table is open ("Choose validators myself")
	const [payeeChoice, setPayeeChoice] = useState<"Staked" | "Stash" | null>("Staked") // where rewards go for a first stake
	const wanted = (useSearch({ strict: false }) as { validator?: string }).validator // "Stake with this validator" on a validator's page
	const preset = useRef<string | null>(null)
	const [note, setNote] = useState<string | null>(null) // what happens next, after a stake or an unstake went through
	const [fromLink, setFromLink] = useState(false) // the choice came from a ?validator= link, not from the person
	const connected = w.status === "connected"
	const me = a?.staking

	// The validators and the staking numbers: read every 30 s, retried when a read fails, and kept on screen while they refresh.
	const infoRead = useRead<any>(source?.staking ? () => source.staking() : null, [source], { every: 30_000 })
	const info = infoRead.data
	const failed = !!infoRead.error

	useEffect(() => {
		// Arriving from a validator's page: that validator is already chosen (and the list is open for someone who already stakes).
		if (!wanted || !info || preset.current === wanted) return
		const v = info.validators.find((x: any) => x.stash === wanted)
		if (!v || v.blocked) return
		preset.current = wanted
		setSelected(new Set([wanted]))
		setFromLink(true)
		setMode("stake")
		if (me?.nominations.length) setChoosing(true)
	}, [wanted, info, me?.nominations.length])

	const linkedV = fromLink && wanted && selected.size === 1 && selected.has(wanted) ? info?.validators.find((x: any) => x.stash === wanted) ?? null : null // a stranger's choice, shown for what it is
	const nameOf = (stash: string) => validatorName(info?.validators.find((v: any) => v.stash === stash) ?? { stash })
	const rate = (v: any) => yearlyRate(info.rewardPerDay, info.totalStaked, v.commission)
	const avgCommission = useMemo(() => (info ? avgCommissionOf(info.validators) : 0), [info])
	const networkRate = useMemo(() => (info ? yearlyRate(info.rewardPerDay, info.totalStaked, avgCommission) : null), [info, avgCommission])
	const left = info?.era.startMs ? info.era.startMs + info.era.lengthMs - Date.now() : null
	const max = info?.maxNominations ?? 16
	const toggle = (stash: string, on: boolean) => setSelected((s) => { const n = new Set(s); on ? n.add(stash) : n.delete(stash); return n })

	if (failed && !netError && !info) return <ErrorBox onRetry={infoRead.retry}>Couldn’t read the validators from the chain after several tries.</ErrorBox>
	const rows = info ? info.validators.filter((v: any) => (list === "active" ? v.active : !v.active)) : []
	const mine = new Set<string>(me?.nominations ?? [])

	// ---- the stake form -----------------------------------------------------------------------------------
	const value = parseAmount(text)
	const first = me ? me.bonded === 0n : false
	const isValidator = !!info?.validators.some((v: any) => v.stash === w.address)
	let label = "Enter an amount", disabled = true, action: (() => void) | null = null
	if (me && a) {
		if (mode === "stake") {
			if (!value) label = "Enter an amount"
			else if (value + FEE_HINT * 2n > a.free) label = "Not enough free SILT"
			else if (first && info?.minNominatorBond && value < info.minNominatorBond) label = `First stake: at least ${amount(info.minNominatorBond)} SILT`
			else if (first && !selected.size && !autoPick(info?.validators ?? [], max).length) label = "No validator is taking stake"
			else { label = first ? `Stake ${amount(value)} SILT` : `Stake ${amount(value)} SILT more`; disabled = false; action = () => stake(value, first) }
		} else if (!value) label = "Enter an amount"
		else if (value > me.bonded) label = "More than you have staked"
		else { label = `Unstake ${amount(value)} SILT`; disabled = false; action = () => unstake(value) }
	}
	// Bonded but behind nobody (for example the second approval was declined): the stake earns nothing until validators are chosen.
	const unfinished = !!me && me.bonded > 0n && !me.nominations.length && !isValidator // a validator's own stake is behind itself, not behind other validators
	const finishTargets = () => (selected.size ? [...selected] : autoPick(info?.validators ?? [], max).map((x: any) => x.stash))
	const finish = () => send({ pallet: "Staking", method: "nominate", args: { targets: finishTargets() } }, { what: `Stake behind ${finishTargets().map(nameOf).join(", ")}`, onInBlock: () => setSelected(new Set()) })
	const typed = mode === "stake" && !!value // an amount is typed in the form above: the table's button then stakes it too
	const sameNow = !!me?.nominations.length && sameSet(me.nominations, selected)
	const unchanged = sameNow && !typed // nothing to change: the same validators and no new amount
	const replaces = !!me?.nominations.length && selected.size > 0 && !sameNow // nominate swaps the whole list
	const twoSteps = typed && !!action && (first || !me?.nominations.length || !sameNow)
	// Too little SILT to stake anything (or the amount asked for is more than there is): on the testnet, point to the faucet.
	const tooLittle = !!a && (a.free <= FEE_HINT * 4n || label === "Not enough free SILT" || (first && !!info?.minNominatorBond && a.free < info.minNominatorBond + FEE_HINT * 2n))
	const over = label === "Not enough free SILT" || label === "More than you have staked"
	// Staking is up to two approvals: the bond (or the extra bond), then the choice of validators. Silt Wallet takes no batch from a page, so they
	// are separate requests. The second is needed whenever the account would end up behind nobody: a first stake, or more stake with no validators.
	// Nothing here may stop quietly between the two: every way out says what is left, and "Finish" (below) sends the second step.
	async function stake(v: bigint, firstStake: boolean, choose = false) { // choose: the validators ticked in the table are the ones to back, even if some are already chosen
		// nominate REPLACES the list, so it is sent only when it changes something; a validator's account is never turned into a nominator.
		const wantsChange = choose && selected.size > 0 && !sameSet(me?.nominations ?? [], selected)
		const needValidators = !isValidator && (firstStake || !me?.nominations.length || wantsChange)
		setNote(null)
		// Which round the stake counts from is read from the chain once the transaction is in: the nomination's submitted_in + 1 for a first
		// stake, CurrentEra + 1 for more stake. If that read fails the note is left out rather than guessed.
		// Both era numbers are read at the block the transaction was included in, so a round boundary can't fall between the event and the read.
		const done = async (added: boolean, blockHash?: string) => {
			try {
				const rd = await source.rounds(blockHash)
				if (!rd) return
				const era = rd.era, cur = added ? rd.current : null
				const nominatedIn = added ? null : (await source.account(w.address)).staking.nominatedIn
				const round = added ? (cur === null ? null : cur + 1) : nominatedIn === null ? null : nominatedIn + 1
				if (round !== null) setNote(stakedNote({ added, amountText: amount(v), era, round, now: Date.now() }))
			} catch { /* no note: better none than a wrong round */ }
		}
		if (!needValidators) {
			const r0 = await send({ pallet: "Staking", method: "bond_extra", args: { max_additional: String(v) } }, { what: `Stake ${amount(v)} more SILT`, onInBlock: () => setText("") })
			if (r0.status === "final" || r0.status === "in-block") void done(true, (r0 as any).blockHash)
			return
		}
		const targets = selected.size ? [...selected] : autoPick(info.validators, max).map((x: any) => x.stash)
		const call = firstStake
			? { pallet: "Staking", method: "bond", args: { value: String(v), payee: payeeChoice ?? "Staked" } }
			: { pallet: "Staking", method: "bond_extra", args: { max_additional: String(v) } }
		const r = await send(call, { what: `Step 1 of 2 · stake ${amount(v)} SILT${firstStake ? "" : " more"}`, until: "in-block" })
		if (r.status === "busy") { say("Another request is still open in Silt Wallet. Finish or close it, then try again."); return }
		if (r.status === "rejected" || r.status === "failed" || r.status === "dropped") return // the page already says so, and nothing was staked
		if (r.status !== "final" && r.status !== "in-block") {
			// The wallet answered with something this page doesn't know, so it can't tell whether the SILT is staked yet.
			say(<><b>Step 1 was sent, but the page didn’t see it confirmed ({String(r.status)}). </b>Check your stake below. If it shows staked but not behind a validator, press “Finish: stake behind the chosen validators”. If nothing changed, nothing was staked.</>)
			return
		}
		setText("")
		const r2 = await send({ pallet: "Staking", method: "nominate", args: { targets } }, { what: `Step 2 of 2 · stake behind ${targets.map(nameOf).join(", ")}`, onInBlock: () => setSelected(new Set()) })
		if (r2.status === "final" || r2.status === "in-block") void done(!firstStake, (r2 as any).blockHash)
		if (r2.status === "rejected" || r2.status === "failed" || r2.status === "dropped" || r2.status === "busy") say(<><b>Your SILT is staked, but not behind a validator yet, so it earns nothing. </b>Press “Finish: stake behind the chosen validators” to choose them.</>)
	}
	const nominate = () => send({ pallet: "Staking", method: "nominate", args: { targets: [...selected] } }, { what: `Stake behind ${[...selected].map(nameOf).join(", ")}`, onInBlock: () => setSelected(new Set()) })
	const unstake = async (v: bigint) => {
		setNote(null)
		const r = await send({ pallet: "Staking", method: "unbond", args: { value: String(v) } }, { what: `Unstake ${amount(v)} SILT`, onInBlock: () => setText("") })
		if (r.status === "final" || r.status === "in-block") setNote(UNSTAKE_NOTE)
	}
	const chill = () => send({ pallet: "Staking", method: "chill", args: {} }, { what: "Stop backing" })
	const setPayee = (payee: string) => send({ pallet: "Staking", method: "set_payee", args: { payee } }, { what: payee === "Staked" ? "Add rewards to my stake" : "Pay rewards to my free balance" })
	const withdraw = () => send({ pallet: "Staking", method: "withdraw_unbonded", args: { num_slashing_spans: 0 } }, { what: "Withdraw unlocked SILT" })
	const claim = (r: any) => send({ pallet: "Staking", method: "payout_stakers", args: { validator_stash: r.validator, era: r.era } }, { what: `Pay out daily reward round ${r.era} rewards` })
	const setMax = () => {
		if (!a || !me) return
		const v = mode === "stake" ? (a.free > FEE_HINT * 4n ? a.free - FEE_HINT * 4n : 0n) : me.bonded
		setText(formatAmount(v, { dp: 9, group: false }))
	}
	// Where rewards go: a first stake sends it with the bond; someone who already stakes sees their current choice and can save a change.
	const staking = !!me && me.bonded > 0n
	// The chain can pay rewards to the stake, the free balance, the controller, nowhere, or any other account: show the real one.
	const payee = me?.payee
	const paidTo: "Staked" | "Stash" | null = payee === "Staked" || payee === "Stash" ? payee : null
	const otherPayee: string | null = !staking || paidTo ? null : payee === "Controller" ? "your controller account" : payee === "None" ? "nowhere: rewards are not paid out" : payee && typeof payee === "object" && payee.Account ? `another account (${shortAddress(payee.Account)})` : "somewhere other than your stake or free balance"
	useEffect(() => { if (staking) setPayeeChoice(paidTo) }, [staking, paidTo])
	const payeeDirty = staking && payeeChoice !== null && payeeChoice !== paidTo
	// What this amount would earn each day at today's numbers: the daily reward × your share of the pool (your stake counts in it), after commission.
	const calc = (() => {
		if (!info || mode !== "stake" || !value) return null
		return amountReturn({ rewardPerDay: info.rewardPerDay, totalStaked: info.totalStaked, amount: BigInt(value), validators: info.validators, picks: selected.size ? [...selected] : me?.nominations ?? [] })
	})()
	// Rewards are paid for everyone automatically each day. Only a payout that is still waiting after more than 2 days gets a button (anyone may trigger it: payout_stakers).
	const overdue: any[] = (me?.rewards ?? []).filter((r: any) => !r.claimed && (info?.era.index ?? r.era) - r.era > 2).sort((x: any, y: any) => x.era - y.era)
	const overdueTotal = overdue.reduce((t: bigint, r: any) => t + BigInt(r.reward ?? 0), 0n)
	const per100 = info && info.totalStaked > 0n ? (info.rewardPerEra * 100n * GRAIN) / info.totalStaked : null

	return (
		<section className="flex flex-col gap-4 py-4 lg:block">
			<PageHead title="Stake" sub="Stake your SILT behind validators and earn rewards. All new SILT, 0.25 a block (about 7,200 a day), goes to people who stake. Your stake is never cut, and you can unstake at once." />
			<OneValidatorNote active={info ? info.validators.filter((v: any) => v.active).length : undefined} />
			{info ? (
				<>
					<ReadNote read={infoRead} className="max-lg:order-2 lg:mb-2" />
					<dl className="grid grid-cols-2 gap-4 max-lg:order-2 lg:mb-2 lg:grid-cols-4">
						<Stat label="Next payout" tip={`Rewards are worked out and paid once every 24 hours. This is daily reward round ${info.era.index}.`} value={left !== null ? "in " + duration(left) : "—"} />
						<Stat label="Staked" tip="All the SILT locked behind validators." value={<>{amount(info.totalStaked, { dp: 2, min: 2 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></>} />
						<Stat label="Paid a day" tip="SILT the chain pays to people who stake every day, shared by stake." value={<>≈ {amount(info.rewardPerDay, { dp: 0 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></>} />
						<Stat label="Return now" tip={"A simple daily rate from today’s numbers: SILT paid to stakers per day ÷ SILT staked, after average commission. It changes as stake changes; it isn’t a promise. " + RATE_NOTE} value={<DailyYield yearly={networkRate} />} note="Falls as more SILT is staked." />
					</dl>
				</>
			) : (
				<div className="mb-4 max-lg:order-2"><Skeleton rows={2} /></div>
			)}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 max-lg:contents lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
					<Panel title="Choose validators" className={cn("max-lg:order-3 lg:col-span-2 lg:col-start-1 lg:row-start-3", !choosing && "hidden")} right={info ? <Tabs label="Show" value={list} onChange={setList} options={[["active", `Active (${info.validators.filter((v: any) => v.active).length})`], ["waiting", `Waiting (${info.validators.filter((v: any) => !v.active).length})`]]} /> : null}>
						{!info ? <Skeleton rows={6} /> : (
							<>
								<DataTable
									rows={rows}
									rowKey={(v: any) => v.stash}
									empty={list === "active" ? "No active validators." : "No waiting validators."}
									defaultSort={{ key: "backing", dir: -1 }}
									onRowClick={(v: any) => { if (!v.blocked && (selected.has(v.stash) || selected.size < max)) toggle(v.stash, !selected.has(v.stash)) }}
									columns={[
										{ key: "pick", label: <span className="sr-only">Select</span>, cell: (v: any) => (
											<Check checked={selected.has(v.stash)} disabled={v.blocked || (!selected.has(v.stash) && selected.size >= max)} label={"Select " + validatorName(v)} onChange={(on) => toggle(v.stash, on)} />
										) },
										{ key: "name", label: "Validator", sort: (v: any) => validatorName(v).toLowerCase(), cell: (v: any) => (
											<span className="flex items-center gap-2">
												<Link to="/validator/$stash" params={{ stash: v.stash }} className="max-w-[9.5rem] truncate md:max-w-[18rem] underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"><b className={v.name ? "" : "font-mono"}>{v.name || <AddressText address={v.stash} />}</b></Link>
												{mine.has(v.stash) ? <Chip tone="neutral">yours</Chip> : null}
											</span>
										) },
										{ key: "commission", label: "Commission", num: true, sort: (v: any) => v.commission, cell: (v: any) => (v.commission * 100).toFixed(2) + "%" },
										{ key: "noms", label: "Stakers", num: true, hideOnPhone: true, sort: (v: any) => (v.active ? v.nominators ?? 0 : null), cell: (v: any) => (v.active ? (v.nominators ?? 0).toLocaleString("en-US") : <WithTip text="Counted once the validator is active (from the round’s exposure)."><span>—</span></WithTip>) },
										{ key: "self", label: "Self-stake", num: true, hideOnPhone: true, sort: (v: any) => Number(v.selfStake), cell: (v: any) => compact(v.selfStake) },
										{ key: "backing", label: "Total backing", num: true, sort: (v: any) => Number(v.backing), cell: (v: any) => compact(v.backing) },
										{ key: "rate", label: "Network avg. return", num: true, sort: (v: any) => (v.active ? rate(v) : null), cell: (v: any) => (v.active ? <span className="text-up">{<DailyYield yearly={rate(v)} />}</span> : <span className="text-foreground/50">—</span>) },
										{ key: "status", label: "Status", cell: (v: any) => <Chip tone={v.blocked ? "warn" : v.active ? "ok" : "neutral"}>{v.blocked ? "not taking nominations" : v.active ? "active" : "waiting"}</Chip> },
									]}
								/>
								<p className="text-foreground/60 mt-3 text-sm">
									Pick up to {Math.min(max, info.validators.filter((v: any) => !v.blocked).length)}. {info.validatorCount <= 1 ? "Silt starts with one validator; waiting validators can be staked behind now and become active when the count is raised." : ""}
								</p>
								<div className={cn("bg-card border-foreground/10 sticky bottom-3 z-10 mt-3 flex flex-wrap items-center gap-3 rounded-lg border p-3", !selected.size && "border-dashed")}>
									<b>{selected.size ? `${selected.size} selected` : "None selected"}</b>
									{selected.size ? <button type="button" className="text-foreground/60 underline" onClick={() => setSelected(new Set())}>Clear</button> : null}
									<span className="flex-1" />
									{!connected ? (
										<span className="text-foreground/60 text-sm">Connect to stake behind</span>
									) : (
										<span className="flex flex-col items-end">
											<ActionButton disabled={busy || !selected.size || isValidator || unchanged || (typed ? !action : !(me?.bonded > 0n))} onClick={typed && action ? () => stake(value!, first, true) : nominate}>{typed ? (action ? `Stake ${amount(value!)} SILT behind ${selected.size || "…"} validator${selected.size === 1 ? "" : "s"}` : label) : selected.size ? `Stake behind ${selected.size} validator${selected.size > 1 ? "s" : ""}` : "Stake behind"}</ActionButton>
											{!selected.size ? <span className="text-foreground/60 mt-1 text-xs">Pick a validator first</span>
												: isValidator ? <span className="text-foreground/60 mt-1 max-w-[22rem] text-right text-xs">This account is a validator, so it can’t also stake behind other validators.</span>
												: unchanged ? <span className="text-foreground/60 mt-1 text-xs">Your stake is already behind these</span>
												: !typed && !(me?.bonded > 0n) ? <span className="text-foreground/60 mt-1 text-xs">Enter an amount above to stake</span>
												: replaces ? <span className="text-warn mt-1 max-w-[22rem] text-right text-xs">This replaces the validators your stake is behind now ({me.nominations.map(nameOf).join(", ")}). {twoSteps ? "Two approvals: the stake, then the validators." : ""}</span>
												: twoSteps ? <span className="text-foreground/60 mt-1 text-xs">Two approvals: the stake, then the validators.</span> : null}
										</span>
									)}
								</div>
							</>
						)}
					</Panel>
					<Panel title="Your rewards per daily reward round" className="min-w-0 max-lg:order-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
						<p className="mb-3 text-[1.7rem] leading-snug">Silt’s payout service pays rewards every day. If one is ever late, anyone can trigger it.</p>
						{overdue.length ? (
							<div className="border-foreground/15 mb-3 flex flex-wrap items-center gap-3 rounded-lg border p-3">
								<p className="text-foreground/80 min-w-0 flex-1 text-base">{overdueTotal > 0n ? amount(overdueTotal, { dp: 4, min: 4 }) + " SILT of your" : "Some of your"} rewards haven’t been paid for more than 2 days.</p>
								<ActionButton small disabled={busy} onClick={() => claim(overdue[0])}>Pay out now</ActionButton>
							</div>
						) : null}
						{per100 !== null ? <p className="text-foreground/60 mb-3 text-sm">Now ≈ {amount(per100, { dp: 2 })} SILT per 100 SILT staked</p> : null}
						{!connected ? <Empty>Connect Silt Wallet to see your stake and rewards.</Empty> : me?.rewards === null || me?.rewards === undefined ? <Empty>Reward history appears when the indexer is running.</Empty> : (
							<DataTable rows={me.rewards} rowKey={(r: any) => r.era + ":" + (r.validator ?? "")} empty="No rewards yet: rewards are paid per daily reward round (24 hours) from the round’s snapshot." columns={[
								{ key: "era", label: "Round", cell: (r: any) => String(r.era) },
								{ key: "stake", label: "Your stake", num: true, cell: (r: any) => (r.stake == null ? "—" : a4(r.stake)) },
								{ key: "reward", label: "Reward", num: true, cell: (r: any) => r.reward == null ? <span className="text-foreground/60">not paid yet</span> : <span className="text-up">+{a4(r.reward)} SILT</span> },
								{ key: "st", label: "Status", cell: (r: any) => (r.claimed ? <Chip tone="ok">paid</Chip> : <Chip tone="neutral">waiting for payout</Chip>) },
							]} />
						)}
					</Panel>
				<div className="min-w-0 max-lg:order-1 lg:col-start-1 lg:row-start-1"><Panel title="Stake SILT">
					{connected && (!me || !a) ? <Skeleton rows={4} /> : (
						<>
							{connected && me && a ? (
								<>
									<dl className="text-base">
										<Row label="Staked">{a4(me.bonded)} SILT</Row>
										<Row label="Free SILT">{a4(a.free)} SILT</Row>
									</dl>
									{(() => { const t = info?.era ? firstRewardNote({ era: info.era, now: Date.now(), nominatedIn: me.nominatedIn ?? null, staked: me.bonded > 0n, hasRewards: Array.isArray(me.rewards) ? me.rewards.length > 0 : null }) : null; return t ? <p className="text-foreground/70 mt-2 text-sm" data-first-reward>{t}</p> : null })()}
									{me.unlocking?.length ? (
										<p className="mt-2 text-base">Unlocking (validator delay): {me.unlocking.map((u: any) => amount(u.value) + " SILT at daily reward round " + u.era).join(", ")} <button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={busy} onClick={withdraw}>Withdraw unlocked</button></p>
									) : null}
									<div className="my-3"><Tabs label="Stake or unstake" value={mode} onChange={(m) => { setMode(m); clear() }} options={[["stake", "Stake"], ["unstake", "Unstake"]]} /></div>
								</>
							) : null}
							{mode === "unstake" ? (
								<p className={cn("mb-3 rounded-lg border px-3 py-2 text-base", isValidator ? "border-down/40 bg-down/10 text-down" : "border-warn/40 bg-warn/10 text-warn")}>
									{isValidator ? "You are a validator: your own stake unlocks after 28 daily reward rounds and stays slashable until then." : UNSTAKE_NOTE}
								</p>
							) : null}
							{unfinished && mode === "stake" && state.kind !== "wait" ? (
								<div className="border-warn/40 bg-warn/10 text-warn mb-3 rounded-lg border px-3 py-2 text-base">
									<p>Your stake isn’t earning yet: it isn’t behind any validator.</p>
									<ActionButton small disabled={busy} className="mt-2" onClick={finish}>Finish: stake behind the chosen validators</ActionButton>
								</div>
							) : null}
							<label className="block">
								<span className="text-foreground/60 text-sm"><Tip label={mode === "stake" ? "SILT to stake" : "SILT to unstake"} text={mode === "stake" ? "How much SILT to lock behind validators." : "How much of your stake to take back."} /></span>
								<span data-field className={cn(inputCls, "mt-1 flex items-center gap-2", over && "border-down")}>
									<input inputMode="decimal" autoComplete="off" placeholder="0" aria-label="Amount of SILT" value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1 bg-transparent text-2xl outline-none" />
									{connected ? <button type="button" className="text-link min-h-[2.4rem] min-w-[2.4rem] text-base font-bold" onClick={setMax}>Max</button> : null}
								</span>
							</label>
							{calc ? (
								<div className="bg-foreground/5 mt-3 rounded-lg p-4">
									<p className="text-xl font-bold tabular-nums">≈ {amount(calc.perDay, { dp: calc.perDay < 1_000_000_000n ? 4 : 2, min: 2 })} SILT a day now</p>
									<p className="mt-0.5 text-base">{<DailyYield yearly={calc.yearly} suffix=" a day" />}, after validator commission · falls as more SILT is staked</p>
								</div>
							) : mode === "stake" ? <p className="text-foreground/70 mt-3 text-[1.7rem] leading-snug">Enter an amount to see what it could earn each day.</p> : null}
							{mode === "stake" && !staking ? (
								<fieldset className="mt-4">
									<legend className="text-foreground/70 mb-1 text-base font-bold">Rewards</legend>
									{otherPayee ? <p className="border-warn/40 bg-warn/10 text-warn mb-1 rounded-lg border px-3 py-2 text-base">Your rewards currently go to {otherPayee}. Choose one below and save to change it.</p> : null}
									{([["Staked", "Add rewards to my stake (compounds)"], ["Stash", "Pay to my free balance"]] as const).map(([v, text]) => (
										<label key={v} className="hover:bg-foreground/5 flex min-h-[4.4rem] cursor-pointer items-center gap-3 rounded-lg px-2 text-base">
											<input type="radio" name="payee" value={v} checked={payeeChoice === v} onChange={() => setPayeeChoice(v)} className="accent-primary h-5 w-5" />
											{text}
										</label>
									))}
									<p className="text-foreground/70 mt-1 px-2 text-sm">{RESTAKE_NOTE}</p>
									<p className="text-foreground/60 mt-1 px-2 text-sm">This choice covers all the SILT this account stakes. To do both, stake from two accounts and pick one choice on each.</p>
									{payeeDirty ? <p className="text-warn mt-2 px-2 text-base">This changes where rewards go for all {a4(me!.bonded)} SILT staked from this account.</p> : null}
									{payeeDirty ? <ActionButton small disabled={busy} className="mt-1" onClick={() => payeeChoice && setPayee(payeeChoice)}>Save this choice</ActionButton> : null}
								</fieldset>
							) : null}
							{mode === "stake" && info ? (
								<div className="mt-3 text-base">
									{linkedV ? (
										<div className="border-warn/40 bg-warn/10 mb-2 rounded-lg border px-3 py-2 text-base">
											<p><b>This validator came from a link, not from you:</b> {validatorName(linkedV)}</p>
											<p className="text-foreground/80 mt-0.5">Address <span className="break-all font-mono">{linkedV.stash}</span> · commission {(linkedV.commission * 100).toFixed(2)}%</p>
											<p className="text-foreground/80 mt-0.5">Check that this is the validator you want before you approve.{me?.nominations.length ? ` Backing it replaces the validators your stake is behind now (${me.nominations.map(nameOf).join(", ")}).` : ""}</p>
										</div>
									) : null}
									{me?.nominations.length ? (
										<p><span className="text-foreground/60">Your stake is behind: </span><b>{me.nominations.map(nameOf).join(", ")}</b></p>
									) : (
										(() => {
											const picked = selected.size ? info.validators.filter((v: any) => selected.has(v.stash)) : autoPick(info.validators, max)
											const live = picked.filter((v: any) => v.active)
											return (
												<>
													<p><b>Validators: {picked.length} {linkedV ? "from a link" : selected.size ? "chosen by you" : "chosen for you"}</b></p>
													{!selected.size ? <p className="text-foreground/80 mt-0.5 text-[1.7rem] leading-snug">{AUTO_PICK_RULE}</p> : null}
													{picked.length ? <button type="button" className="text-link mt-1 mr-5 block min-h-[2.4rem] underline" aria-expanded={showNames} onClick={() => setShowNames((v) => !v)}>{showNames ? "Hide validators" : "Show validators"}</button> : null}
													{showNames && picked.length ? (
														<div className="mt-1">
															<p className="text-foreground/70 text-base">{live.length ? `${unfinished ? "Active now" : "Earning now"}: ${live.map((v: any) => validatorName(v)).join(", ")}. ` : "None are active yet. "}{picked.length > live.length ? "The others count once they become active." : ""}</p>
															{picked.length > live.length ? <p className="text-foreground/70 mt-0.5 text-base">Waiting: {picked.filter((v: any) => !v.active).map((v: any) => validatorName(v)).join(", ")}</p> : null}
														</div>
													) : null}
												</>
											)
										})()
									)}
									<button type="button" className="text-link mt-1 block min-h-[2.4rem] underline" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)}>{choosing ? "Hide the validator table" : me?.nominations.length ? "Change validators" : "Choose validators myself"}</button>
								</div>
							) : null}
							{connected && mode === "stake" && first ? <p className="text-foreground/60 mt-2 text-base">First stake takes two wallet approvals: stake, then choose the validators.</p> : null}
							{connected ? (
								<>
									<ActionButton className="mt-3 w-full" disabled={disabled || busy} onClick={() => action?.()}>{disabled ? (mode === "stake" ? "Stake" : "Unstake") : label}</ActionButton>
									{mode === "stake" && connected && tooLittle ? <p className="mt-2 text-center text-base"><FaucetLink /></p> : null}
									{disabled ? <p className={cn("mt-1 text-center text-sm", over ? "text-down" : "text-foreground/60")}>{label}</p> : null}
									{me?.nominations.length ? <p className="mt-3 text-base"><button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={busy} onClick={chill}>Stop backing</button> <span className="text-foreground/60">(your SILT stays staked and earns nothing until you stake behind again)</span></p> : null}
									<TxResult state={state} />
									{note && state.kind === "ok" ? <p role="status" className="bg-up/10 mt-2 rounded-lg px-3 py-2 text-[1.4rem]">{note}</p> : null}
								</>
							) : (
								<ActionButton className="mt-3 w-full" disabled={!source || w.status === "connecting"} onClick={() => wallet?.connect()}>{w.status === "connecting" ? "Connecting…" : "Connect Silt Wallet"}</ActionButton>
							)}
						</>
					)}
				</Panel></div>
			</div>
			{connected && staking && me ? <RewardsChoice bonded={me.bonded} payee={me.payee} /> : null}
		</section>
	)
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
	<div className="border-foreground/5 flex items-center justify-between gap-4 border-b py-2 last:border-0">
		<dt className="text-foreground/60">{label}</dt>
		<dd className="text-right">{children}</dd>
	</div>
)
