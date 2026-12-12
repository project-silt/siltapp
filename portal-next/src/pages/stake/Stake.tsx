import { Link } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import { Amt, Chip, DataTable, Empty, ErrorBox, PageHead, Panel, Skeleton, Stat, Tabs, Tip, WithTip } from "@/components/silt/ui"
import { amount, compact, duration, formatRate, yearlyRate } from "@/lib/format"
import { validatorName } from "@/pages/validators/Validators"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { Button } from "@/ui/atoms/Button"
import { cn } from "@/util/cn"
import { GRAIN, parseAmount } from "@silt/lib/units.mjs"
import { formatAmount } from "@silt/lib/units.mjs"

const FEE_HINT = 3_100_000n
const RATE_NOTE = "High at launch because Silt pays a fixed ~7,200 SILT a day to stakers while supply is still small, the way early Bitcoin paid 50 BTC a block. It falls as more SILT is staked."

// Stake SILT behind validators: pick validators, stake, unstake, rewards per era. Same calls as the current portal
// (Staking.bond / bond_extra / nominate / unbond / chill / set_payee / withdraw_unbonded / payout_stakers).
export const StakePage = () => {
	const { source, account: a, walletState: w, wallet } = useSilt()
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

	if (failed && !info) return <ErrorBox>Couldn’t read the validators from the chain. Reload to try again.</ErrorBox>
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
			else { label = first ? `Stake ${amount(value)} SILT and nominate` : `Stake ${amount(value)} SILT more`; disabled = false; action = () => stake(value, first) }
		} else if (!value) label = "Enter an amount"
		else if (value > me.bonded) label = "More than you have staked"
		else { label = `Unstake ${amount(value)} SILT`; disabled = false; action = () => unstake(value) }
	}
	async function stake(v: bigint, firstStake: boolean) {
		if (!firstStake) {
			await send({ pallet: "Staking", method: "bond_extra", args: { max_additional: String(v) } }, { what: `Stake ${amount(v)} more SILT`, onInBlock: () => setText("") })
			return
		}
		const r = await send({ pallet: "Staking", method: "bond", args: { value: String(v), payee: "Staked" } }, { what: `Step 1 of 2 · stake ${amount(v)} SILT`, until: "in-block" })
		if (r.status !== "final" && r.status !== "in-block") return
		setText("")
		const targets = selected.size ? [...selected] : [info.validators.find((x: any) => x.active).stash]
		await send({ pallet: "Staking", method: "nominate", args: { targets } }, { what: `Step 2 of 2 · nominate ${targets.map(nameOf).join(", ")}` })
	}
	const nominate = () => send({ pallet: "Staking", method: "nominate", args: { targets: [...selected] } }, { what: `Nominate ${[...selected].map(nameOf).join(", ")}`, onInBlock: () => setSelected(new Set()) })
	const unstake = (v: bigint) => send({ pallet: "Staking", method: "unbond", args: { value: String(v) } }, { what: `Unstake ${amount(v)} SILT`, onInBlock: () => setText("") })
	const chill = () => send({ pallet: "Staking", method: "chill", args: {} }, { what: "Stop nominating" })
	const setPayee = (payee: string) => send({ pallet: "Staking", method: "set_payee", args: { payee } }, { what: payee === "Staked" ? "Add rewards to my stake" : "Pay rewards to my free balance" })
	const withdraw = () => send({ pallet: "Staking", method: "withdraw_unbonded", args: { num_slashing_spans: 0 } }, { what: "Withdraw unlocked SILT" })
	const claim = (r: any) => send({ pallet: "Staking", method: "payout_stakers", args: { validator_stash: r.validator, era: r.era } }, { what: `Claim era ${r.era} rewards` })
	const setMax = () => {
		if (!a || !me) return
		const v = mode === "stake" ? (a.free > FEE_HINT * 4n ? a.free - FEE_HINT * 4n : 0n) : me.bonded
		setText(formatAmount(v, { dp: 9, group: false }))
	}
	const per100 = info && info.totalStaked > 0n ? (info.rewardPerEra * 100n * GRAIN) / info.totalStaked : null

	return (
		<section className="py-4">
			<PageHead title="Stake" sub="Stake your SILT behind validators and earn rewards. All new SILT, 0.25 a block (about 7,200 a day), goes to stakers. Your stake can’t be cut, and you can unstake at once." />
			{info ? (
				<>
					<dl className="mb-2 grid grid-cols-2 gap-4 lg:grid-cols-4">
						<Stat label="Reward period" tip="Rewards are worked out and paid once per period of 24 hours. The chain calls it an era." value={String(info.era.index)} note={left !== null ? "next payout in " + duration(left) : null} />
						<Stat label="Staked" tip="All the SILT locked behind validators." value={compact(info.totalStaked) + " SILT"} />
						<Stat label="Paid a day" tip="SILT the chain pays to stakers every day, shared by stake." value={"≈ " + amount(info.rewardPerDay, { dp: 0 }) + " SILT"} />
						<Stat label="Return now" tip="A simple yearly rate from today’s numbers: SILT paid to stakers per day × 365 ÷ SILT staked, after average commission. It changes as stake changes; it isn’t a promise." value={<span className="text-up">{formatRate(networkRate)}</span>} note="testnet figure" />
					</dl>
					<p className="text-foreground/60 mb-4 text-sm">{RATE_NOTE}</p>
				</>
			) : (
				<div className="mb-4"><Skeleton rows={2} /></div>
			)}
			<div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
				<div className="grid gap-4">
					<Panel title="Validators" right={info ? <Tabs label="Show" value={list} onChange={setList} options={[["active", `Active (${info.validators.filter((v: any) => v.active).length})`], ["waiting", `Waiting (${info.validators.filter((v: any) => !v.active).length})`]]} /> : null}>
						{!info ? <Skeleton rows={6} /> : (
							<>
								<DataTable
									rows={rows}
									rowKey={(v: any) => v.stash}
									empty={list === "active" ? "No active validators." : "No waiting validators."}
									defaultSort={{ key: "backing", dir: -1 }}
									columns={[
										{ key: "pick", label: <span className="sr-only">Select</span>, cell: (v: any) => (
											<input type="checkbox" className="h-5 w-5 accent-primary" checked={selected.has(v.stash)} disabled={v.blocked || (!selected.has(v.stash) && selected.size >= max)} aria-label={"Select " + validatorName(v)} onChange={(e) => toggle(v.stash, e.target.checked)} />
										) },
										{ key: "name", label: "Validator", sort: (v: any) => validatorName(v).toLowerCase(), cell: (v: any) => (
											<span className="flex items-center gap-2">
												<Link to="/validator/$stash" params={{ stash: v.stash }} className="max-w-[9.5rem] truncate underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"><b className={v.name ? "" : "font-mono"}>{validatorName(v)}</b></Link>
												{mine.has(v.stash) ? <Chip tone="ok">yours</Chip> : null}
											</span>
										) },
										{ key: "commission", label: "Commission", num: true, sort: (v: any) => v.commission, cell: (v: any) => (v.commission * 100).toFixed((v.commission * 100) % 1 ? 1 : 0) + "%" },
										{ key: "noms", label: "Nominators", num: true, hideOnPhone: true, sort: (v: any) => (v.active ? v.nominators ?? 0 : null), cell: (v: any) => (v.active ? (v.nominators ?? 0).toLocaleString("en-US") : <WithTip text="Counted once the validator is active (from the era’s exposure)."><span>—</span></WithTip>) },
										{ key: "self", label: "Self-stake", num: true, hideOnPhone: true, sort: (v: any) => Number(v.selfStake), cell: (v: any) => compact(v.selfStake) },
										{ key: "backing", label: "Total backing", num: true, sort: (v: any) => Number(v.backing), cell: (v: any) => compact(v.backing) },
										{ key: "rate", label: "Yearly return", num: true, sort: (v: any) => (v.active ? rate(v) : null), cell: (v: any) => (v.active ? <span className="text-up">{formatRate(rate(v))}</span> : <span className="text-foreground/50">—</span>) },
										{ key: "status", label: "Status", cell: (v: any) => <Chip tone={v.blocked ? "warn" : v.active ? "ok" : "neutral"}>{v.blocked ? "not taking nominations" : v.active ? "active" : "waiting"}</Chip> },
									]}
								/>
								<p className="text-foreground/60 mt-3 text-sm">
									Pick up to {max}. {info.validatorCount <= 1 ? "Silt v2 starts with one validator; waiting validators can be nominated now and become active when the count is raised." : ""}
								</p>
								<div className={cn("bg-card border-foreground/10 sticky bottom-3 mt-3 flex flex-wrap items-center gap-3 rounded-lg border p-3", !selected.size && "opacity-80")}>
									<b>{selected.size ? `${selected.size} selected` : "None selected"}</b>
									{selected.size ? <button type="button" className="text-foreground/60 underline" onClick={() => setSelected(new Set())}>Clear</button> : null}
									<span className="flex-1" />
									{!connected ? <span className="text-foreground/60 text-sm">Connect Silt Wallet to nominate</span> : !(me?.bonded > 0n) ? <span className="text-foreground/60 text-sm">Stake some SILT first</span> : null}
									<Button disabled={!selected.size || !connected || !(me?.bonded > 0n)} onClick={nominate}>Nominate</Button>
								</div>
							</>
						)}
					</Panel>
					<Panel title="Your rewards per era" right={per100 !== null ? <span className="text-foreground/60 text-sm">Now ≈ {amount(per100, { dp: 2 })} SILT per 100 SILT staked, per era (24 h)</span> : null}>
						{!connected ? <Empty>Connect Silt Wallet to see your stake and rewards.</Empty> : me?.rewards === null || me?.rewards === undefined ? <Empty>Reward history appears when the indexer is running.</Empty> : (
							<DataTable rows={me.rewards} rowKey={(r: any) => r.era + ":" + (r.validator ?? "")} empty="No rewards yet: rewards are paid per era (24 hours) from the era’s snapshot." columns={[
								{ key: "era", label: "Era", cell: (r: any) => String(r.era) },
								{ key: "stake", label: "Your stake", num: true, cell: (r: any) => (r.stake == null ? "—" : amount(r.stake, { dp: 2, min: 2 })) },
								{ key: "reward", label: "Reward", num: true, cell: (r: any) => <span className="text-up">+{amount(r.reward, { dp: 4, min: 4 })} SILT</span> },
								{ key: "st", label: "Status", cell: (r: any) => (r.claimed ? <Chip tone="ok">paid</Chip> : <span className="flex items-center gap-2"><Chip tone="warn">unclaimed</Chip><button type="button" className="underline" onClick={() => claim(r)}>Claim</button></span>) },
							]} />
						)}
						<p className="text-foreground/60 mt-3 text-sm">Anyone can trigger a payout, so rewards are usually paid without you doing anything. Unclaimed rewards stay claimable for 84 eras.</p>
					</Panel>
				</div>
				<Panel title="Your stake">
					{!connected ? (
						<Empty><span>Connect Silt Wallet to stake.</span><span className="mt-3 flex justify-center"><Button disabled={!source || w.status === "connecting"} onClick={() => wallet?.connect()}>Connect</Button></span></Empty>
					) : !me || !a ? <Skeleton rows={4} /> : (
						<>
							<dl className="text-sm">
								<Row label="Staked"><Amt g={me.bonded} unit="SILT" /></Row>
								<Row label="Nominating">{me.nominations.length ? me.nominations.map(nameOf).join(", ") : "nobody yet"}</Row>
								<Row label="Rewards go to">
									<select aria-label="Reward destination" disabled={first} value={me.payee} onChange={(e) => setPayee(e.target.value)} className="bg-card border-foreground/20 rounded-md border px-2 py-1 text-sm">
										<option value="Staked">Added to your stake</option>
										<option value="Stash">Your free balance</option>
									</select>
								</Row>
								<Row label="Free SILT"><Amt g={a.free} unit="SILT" /></Row>
							</dl>
							{me.unlocking?.length ? (
								<p className="mt-2 text-sm">Unlocking (validator delay): {me.unlocking.map((u: any) => amount(u.value) + " SILT at era " + u.era).join(", ")} <button type="button" className="underline" onClick={withdraw}>Withdraw unlocked</button></p>
							) : null}
							<div className="my-3"><Tabs label="Stake or unstake" value={mode} onChange={(m) => { setMode(m); clear() }} options={[["stake", "Stake"], ["unstake", "Unstake"]]} /></div>
							<label className="block">
								<span className="text-foreground/60 text-xs"><Tip label={mode === "stake" ? "SILT to stake" : "SILT to unstake"} text={mode === "stake" ? "How much SILT to lock behind the validators you pick." : "How much of your stake to take back."} /></span>
								<span className="bg-card border-foreground/20 mt-1 flex items-center gap-2 rounded-lg border px-3 py-2">
									<input inputMode="decimal" autoComplete="off" placeholder="0" aria-label="Amount of SILT" value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1 bg-transparent text-lg outline-none" />
									<button type="button" className="text-primary text-sm font-bold" onClick={setMax}>Max</button>
								</span>
							</label>
							{mode === "unstake" ? (
								<p className={cn("mt-2 text-sm", isValidator ? "text-down" : "text-foreground/60")}>
									{isValidator ? "You are a validator: your own stake unlocks after 28 eras and stays slashable until then." : "Unstaked SILT is free in the same block. Unstaking during an era forfeits this era’s reward on the part you unstake."}
								</p>
							) : first ? (
								<p className="text-foreground/60 mt-2 text-sm">First stake takes two wallet approvals: stake, then nominate {selected.size ? `the ${selected.size} validator${selected.size > 1 ? "s" : ""} you selected.` : "the active validator."}</p>
							) : null}
							<Button className="mt-3 w-full" disabled={disabled} onClick={() => action?.()}>{label}</Button>
							{me.nominations.length ? <p className="mt-3 text-sm"><button type="button" className="underline" onClick={chill}>Stop nominating</button> <span className="text-foreground/60">(your SILT stays staked and earns nothing until you nominate again)</span></p> : null}
							<TxResult state={state} />
						</>
					)}
				</Panel>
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
