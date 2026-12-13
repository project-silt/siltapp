import { Link } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import { ActionButton, Check, Chip, DataTable, Empty, ErrorBox, inputCls, PageHead, Panel, Skeleton, Stat, Tabs, Tip, WithTip } from "@/components/silt/ui"
import { amount, compact, duration, formatRate, rateTooHigh, RATE_TOO_HIGH, yearlyRate } from "@/lib/format"
import { validatorName } from "@/pages/validators/Validators"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { GRAIN, parseAmount } from "@silt/lib/units.mjs"
import { formatAmount } from "@silt/lib/units.mjs"

const FEE_HINT = 3_100_000n
const a4 = (x: bigint) => amount(x, { dp: 4, min: 4 })
const RATE_NOTE = "High at launch because Silt pays a fixed ~7,200 SILT a day to stakers while supply is still small, the way early Bitcoin paid 50 BTC a block. It falls as more SILT is staked."

// Stake SILT behind validators: pick validators, stake, unstake, rewards per era. Same calls as the current portal
// (Staking.bond / bond_extra / nominate / unbond / chill / set_payee / withdraw_unbonded / payout_stakers).
export const StakePage = () => {
	const { source, account: a, walletState: w, wallet, error: netError } = useSilt()
	const { send, state, clear } = useSendTx()
	const [info, setInfo] = useState<any | null>(null)
	const [failed, setFailed] = useState(false)
	const [list, setList] = useState("active")
	const [selected, setSelected] = useState<Set<string>>(new Set())
	const [mode, setMode] = useState("stake")
	const [text, setText] = useState("")
	const connected = w.status === "connected"
	const me = a?.staking

	useEffect(() => {
		if (!source?.staking) return
		let dead = false
		const load = () => source.staking().then((x: any) => !dead && (setInfo(x), setFailed(false)), () => !dead && setFailed(true))
		load()
		const t = setInterval(load, 30_000)
		return () => { dead = true; clearInterval(t) }
	}, [source])

	const nameOf = (stash: string) => validatorName(info?.validators.find((v: any) => v.stash === stash) ?? { stash })
	const rate = (v: any) => yearlyRate(info.rewardPerDay, info.totalStaked, v.commission)
	const networkRate = useMemo(() => {
		if (!info) return null
		const act = info.validators.filter((v: any) => v.active && v.backing > 0n)
		const total = act.reduce((s: bigint, v: any) => s + v.backing, 0n)
		const commission = total > 0n ? act.reduce((s: number, v: any) => s + v.commission * Number(v.backing), 0) / Number(total) : 0
		return yearlyRate(info.rewardPerDay, info.totalStaked, commission)
	}, [info])
	const left = info?.era.startMs ? info.era.startMs + info.era.lengthMs - Date.now() : null
	const max = info?.maxNominations ?? 16
	const toggle = (stash: string, on: boolean) => setSelected((s) => { const n = new Set(s); on ? n.add(stash) : n.delete(stash); return n })

	if (failed && !netError && !info) return <ErrorBox>Couldn’t read the validators from the chain. Reload to try again.</ErrorBox>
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
			else if (first && !selected.size && !info?.validators.some((x: any) => x.active)) label = "Pick a validator"
			else { label = first ? `Stake ${amount(value)} SILT and stake behind` : `Stake ${amount(value)} SILT more`; disabled = false; action = () => stake(value, first) }
		} else if (!value) label = "Enter an amount"
		else if (value > me.bonded) label = "More than you have staked"
		else { label = `Unstake ${amount(value)} SILT`; disabled = false; action = () => unstake(value) }
	}
	const over = label === "Not enough free SILT" || label === "More than you have staked"
	async function stake(v: bigint, firstStake: boolean) {
		if (!firstStake) {
			await send({ pallet: "Staking", method: "bond_extra", args: { max_additional: String(v) } }, { what: `Stake ${amount(v)} more SILT`, onInBlock: () => setText("") })
			return
		}
		const r = await send({ pallet: "Staking", method: "bond", args: { value: String(v), payee: "Staked" } }, { what: `Step 1 of 2 · stake ${amount(v)} SILT`, until: "in-block" })
		if (r.status !== "final" && r.status !== "in-block") return
		setText("")
		const targets = selected.size ? [...selected] : [info.validators.find((x: any) => x.active).stash]
		await send({ pallet: "Staking", method: "nominate", args: { targets } }, { what: `Step 2 of 2 · stake behind ${targets.map(nameOf).join(", ")}` })
	}
	const nominate = () => send({ pallet: "Staking", method: "nominate", args: { targets: [...selected] } }, { what: `Stake behind ${[...selected].map(nameOf).join(", ")}`, onInBlock: () => setSelected(new Set()) })
	const unstake = (v: bigint) => send({ pallet: "Staking", method: "unbond", args: { value: String(v) } }, { what: `Unstake ${amount(v)} SILT`, onInBlock: () => setText("") })
	const chill = () => send({ pallet: "Staking", method: "chill", args: {} }, { what: "Stop backing" })
	const setPayee = (payee: string) => send({ pallet: "Staking", method: "set_payee", args: { payee } }, { what: payee === "Staked" ? "Add rewards to my stake" : "Pay rewards to my free balance" })
	const withdraw = () => send({ pallet: "Staking", method: "withdraw_unbonded", args: { num_slashing_spans: 0 } }, { what: "Withdraw unlocked SILT" })
	const claim = (r: any) => send({ pallet: "Staking", method: "payout_stakers", args: { validator_stash: r.validator, era: r.era } }, { what: `Claim daily reward round ${r.era} rewards` })
	const setMax = () => {
		if (!a || !me) return
		const v = mode === "stake" ? (a.free > FEE_HINT * 4n ? a.free - FEE_HINT * 4n : 0n) : me.bonded
		setText(formatAmount(v, { dp: 9, group: false }))
	}
	const per100 = info && info.totalStaked > 0n ? (info.rewardPerEra * 100n * GRAIN) / info.totalStaked : null

	return (
		<section className="py-4">
			<PageHead title="Stake" sub="Stake your SILT behind validators and earn rewards. All new SILT, 0.25 a block (about 7,200 a day), goes to people who stake. Your stake is never cut, and you can unstake at once." />
			{info ? (
				<>
					<dl className="mb-2 grid grid-cols-2 gap-4 lg:grid-cols-4">
						<Stat label="Daily reward round" tip="Rewards are worked out and paid once per period of 24 hours. The chain calls it a daily reward round." value={String(info.era.index)} note={left !== null ? "next payout in " + duration(left) : null} />
						<Stat label="Staked" tip="All the SILT locked behind validators." value={<>{amount(info.totalStaked, { dp: 2, min: 2 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></>} />
						<Stat label="Paid a day" tip="SILT the chain pays to people who stake every day, shared by stake." value={<>≈ {amount(info.rewardPerDay, { dp: 0 })}<span className="text-foreground/60 text-sm font-normal"> SILT</span></>} />
						<Stat label="Return now" tip={"A simple yearly rate from today’s numbers: SILT paid to stakers per day × 365 ÷ SILT staked, after average commission. It changes as stake changes; it isn’t a promise. " + RATE_NOTE} value={formatRate(networkRate)} note={rateTooHigh(networkRate) ? RATE_TOO_HIGH : "High while little SILT is staked."} />
					</dl>
				</>
			) : (
				<div className="mb-4"><Skeleton rows={2} /></div>
			)}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
				<div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
					<Panel title="Validators" right={info ? <Tabs label="Show" value={list} onChange={setList} options={[["active", `Active (${info.validators.filter((v: any) => v.active).length})`], ["waiting", `Waiting (${info.validators.filter((v: any) => !v.active).length})`]]} /> : null}>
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
												<Link to="/validator/$stash" params={{ stash: v.stash }} className="max-w-[9.5rem] truncate md:max-w-[18rem] underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"><b className={v.name ? "" : "font-mono"}>{validatorName(v)}</b></Link>
												{mine.has(v.stash) ? <Chip tone="neutral">yours</Chip> : null}
											</span>
										) },
										{ key: "commission", label: "Commission", num: true, sort: (v: any) => v.commission, cell: (v: any) => (v.commission * 100).toFixed((v.commission * 100) % 1 ? 1 : 0) + "%" },
										{ key: "noms", label: "Stakers", num: true, hideOnPhone: true, sort: (v: any) => (v.active ? v.nominators ?? 0 : null), cell: (v: any) => (v.active ? (v.nominators ?? 0).toLocaleString("en-US") : <WithTip text="Counted once the validator is active (from the round’s exposure)."><span>—</span></WithTip>) },
										{ key: "self", label: "Self-stake", num: true, hideOnPhone: true, sort: (v: any) => Number(v.selfStake), cell: (v: any) => compact(v.selfStake) },
										{ key: "backing", label: "Total backing", num: true, sort: (v: any) => Number(v.backing), cell: (v: any) => compact(v.backing) },
										{ key: "rate", label: "Network avg. return", num: true, sort: (v: any) => (v.active ? rate(v) : null), cell: (v: any) => (v.active ? (rateTooHigh(rate(v)) ? <WithTip text={RATE_TOO_HIGH}><span className="text-foreground/50">—</span></WithTip> : <span className="text-up">{formatRate(rate(v))}</span>) : <span className="text-foreground/50">—</span>) },
										{ key: "status", label: "Status", cell: (v: any) => <Chip tone={v.blocked ? "warn" : v.active ? "ok" : "neutral"}>{v.blocked ? "not taking nominations" : v.active ? "active" : "waiting"}</Chip> },
									]}
								/>
								<p className="text-foreground/60 mt-3 text-sm">
									Pick up to {max}. {info.validatorCount <= 1 ? "Silt starts with one validator; waiting validators can be staked behind now and become active when the count is raised." : ""}
								</p>
								<div className={cn("bg-card border-foreground/10 sticky bottom-3 mt-3 flex flex-wrap items-center gap-3 rounded-lg border p-3", !selected.size && "opacity-80")}>
									<b>{selected.size ? `${selected.size} selected` : "None selected"}</b>
									{selected.size ? <button type="button" className="text-foreground/60 underline" onClick={() => setSelected(new Set())}>Clear</button> : null}
									<span className="flex-1" />
									{!connected ? (
										<span className="text-foreground/60 text-sm">Connect to stake behind</span>
									) : (
										<span className="flex flex-col items-end">
											<ActionButton disabled={!selected.size || !(me?.bonded > 0n)} onClick={nominate}>{selected.size ? `Stake behind ${selected.size} validator${selected.size > 1 ? "s" : ""}` : "Stake behind"}</ActionButton>
											{!selected.size ? <span className="text-foreground/60 mt-1 text-xs">Pick a validator first</span> : !(me?.bonded > 0n) ? <span className="text-foreground/60 mt-1 text-xs">Stake some SILT first</span> : null}
										</span>
									)}
								</div>
							</>
						)}
					</Panel>
					<Panel title="Your rewards per daily reward round">
						{per100 !== null ? <p className="text-foreground/60 mb-3 text-sm">Now ≈ {amount(per100, { dp: 2 })} SILT per 100 SILT staked</p> : null}
						{!connected ? <Empty>Connect Silt Wallet to see your stake and rewards.</Empty> : me?.rewards === null || me?.rewards === undefined ? <Empty>Reward history appears when the indexer is running.</Empty> : (
							<DataTable rows={me.rewards} rowKey={(r: any) => r.era + ":" + (r.validator ?? "")} empty="No rewards yet: rewards are paid per daily reward round (24 hours) from the round’s snapshot." columns={[
								{ key: "era", label: "Round", cell: (r: any) => String(r.era) },
								{ key: "stake", label: "Your stake", num: true, cell: (r: any) => (r.stake == null ? "—" : a4(r.stake)) },
								{ key: "reward", label: "Reward", num: true, cell: (r: any) => <span className="text-up">+{a4(r.reward)} SILT</span> },
								{ key: "st", label: "Status", cell: (r: any) => (r.claimed ? <Chip tone="ok">paid</Chip> : <span className="flex items-center gap-2"><Chip tone="warn">unclaimed</Chip><ActionButton small onClick={() => claim(r)}>Claim</ActionButton></span>) },
							]} />
						)}
						<p className="text-foreground/60 mt-3 text-sm">Anyone can trigger a payout, so rewards are usually paid without you doing anything. Unclaimed rewards stay claimable for 84 daily reward rounds.</p>
					</Panel>
				</div>
				<div className="order-first min-w-0 lg:order-none"><Panel title="Your stake">
					{!connected ? (
						<Empty><span>Connect Silt Wallet to stake.</span><span className="mt-3 flex justify-center"><ActionButton disabled={!source || w.status === "connecting"} onClick={() => wallet?.connect()}>Connect Silt Wallet</ActionButton></span></Empty>
					) : !me || !a ? <Skeleton rows={4} /> : (
						<>
							<dl className="text-sm">
								<Row label="Staked">{a4(me.bonded)} SILT</Row>
								<Row label="Nominating">{me.nominations.length ? me.nominations.map(nameOf).join(", ") : "nobody yet"}</Row>
								<Row label="Rewards go to">
									<select aria-label="Reward destination" disabled={first} value={me.payee} onChange={(e) => setPayee(e.target.value)} className={cn(inputCls, "py-1")}>
										<option value="Staked">Added to your stake</option>
										<option value="Stash">Your free balance</option>
									</select>
								</Row>
								<Row label="Free SILT">{a4(a.free)} SILT</Row>
							</dl>
							{me.unlocking?.length ? (
								<p className="mt-2 text-sm">Unlocking (validator delay): {me.unlocking.map((u: any) => amount(u.value) + " SILT at daily reward round " + u.era).join(", ")} <button type="button" className="underline" onClick={withdraw}>Withdraw unlocked</button></p>
							) : null}
							<div className="my-3"><Tabs label="Stake or unstake" value={mode} onChange={(m) => { setMode(m); clear() }} options={[["stake", "Stake"], ["unstake", "Unstake"]]} /></div>
							{mode === "unstake" ? (
								<p className={cn("mb-3 rounded-lg border px-3 py-2 text-sm", isValidator ? "border-down/40 bg-down/10 text-down" : "border-warn/40 bg-warn/10 text-warn")}>
									{isValidator ? "You are a validator: your own stake unlocks after 28 daily reward rounds and stays slashable until then." : "Unstaked SILT is free in the same block. Unstaking during a daily reward round forfeits this round’s reward on the part you unstake."}
								</p>
							) : null}
							<label className="block">
								<span className="text-foreground/60 text-xs"><Tip label={mode === "stake" ? "SILT to stake" : "SILT to unstake"} text={mode === "stake" ? "How much SILT to lock behind the validators you pick." : "How much of your stake to take back."} /></span>
								<span className={cn(inputCls, "mt-1 flex items-center gap-2", over && "border-down")}>
									<input inputMode="decimal" autoComplete="off" placeholder="0" aria-label="Amount of SILT" value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1 bg-transparent text-lg outline-none" />
									<button type="button" className="text-link text-sm font-bold" onClick={setMax}>Max</button>
								</span>
							</label>
							{mode === "stake" && first ? <p className="text-foreground/60 mt-2 text-sm">First stake takes two wallet approvals: stake, then nominate {selected.size ? `the ${selected.size} validator${selected.size > 1 ? "s" : ""} you selected.` : "the active validator."}</p> : null}
							<ActionButton className="mt-3 w-full" disabled={disabled} onClick={() => action?.()}>{disabled ? (mode === "stake" ? "Stake" : "Unstake") : label}</ActionButton>
							{disabled ? <p className={cn("mt-1 text-center text-xs", over ? "text-down" : "text-foreground/60")}>{label}</p> : null}
							{me.nominations.length ? <p className="mt-3 text-sm"><button type="button" className="underline" onClick={chill}>Stop backing</button> <span className="text-foreground/60">(your SILT stays staked and earns nothing until you stake behind again)</span></p> : null}
							<TxResult state={state} />
						</>
					)}
				</Panel></div>
			</div>
		</section>
	)
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
	<div className="border-foreground/5 flex items-center justify-between gap-4 border-b py-2 last:border-0">
		<dt className="text-foreground/60">{label}</dt>
		<dd className="text-right">{children}</dd>
	</div>
)
