import { Link } from "@tanstack/react-router"
import { AccountLink, Kv, Panel } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, localTime } from "@/lib/format"
import { stakeStatus } from "@/lib/rounds"
import { validatorName } from "@/pages/validators/Validators"
import { useSilt } from "@/silt/SiltProvider"

type Era = { index: number; startMs: number | null; lengthMs: number }

/** Where the chain pays this account's rewards, in short words (the Stake page's choices, as a statement). */
export const payeeWords = (payee: any): React.ReactNode =>
	payee === "Staked" ? "Added to the stake" : payee === "Stash" ? "Free balance"
		: payee === "Controller" ? "The controller account" : payee === "None" ? "Nowhere: rewards are not paid out"
		: payee && typeof payee === "object" && payee.Account ? <>Another account: <AccountLink address={payee.Account} /></>
		: "Somewhere other than the stake or the free balance"

/** When a round begins (about), from the current round's start and length. */
export const roundBeginsMs = (era: Era, round: number, now: number) => (era.startMs ?? now) + (round - era.index) * era.lengthMs

/**
 * What an account stakes, for anyone looking (no wallet needed): the validators it backs (or "Chain validator"), where rewards go,
 * since when it earns, and what is unlocking. Nothing shows for an account that has no stake, no validators and nothing unlocking.
 */
export const AccountStaking = ({ address, staking }: { address: string; staking: any }) => {
	const { source } = useSilt()
	const sd = useRead<any>(source?.staking ? () => source.staking() : null, [source], { every: 30_000 })
	const bonded: bigint = staking?.bonded ?? 0n
	const noms: string[] = staking?.nominations ?? []
	const unlocking: { value: bigint; era: number }[] = staking?.unlocking ?? []
	const validators: any[] = sd.data?.validators ?? []
	const isValidator = validators.some((v) => v.stash === address)
	if (!staking || (bonded === 0n && !noms.length && !unlocking.length && !isValidator)) return null
	const era: Era | undefined = sd.data?.era
	const now = Date.now()
	const link = (stash: string) => (
		<Link key={stash} to="/validator/$stash" params={{ stash }} className="underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground">
			<b>{validatorName(validators.find((v) => v.stash === stash) ?? { stash })}</b>
		</Link>
	)
	const behind = isValidator ? link(address) : noms.length ? <span className="flex flex-wrap gap-x-3 gap-y-1">{noms.map(link)}</span> : bonded > 0n ? "Not behind any validator yet" : null
	const earning = bonded > 0n && era
		? stakeStatus({ era, now, nominatedIn: staking.nominatedIn ?? null, hasChoice: noms.length > 0 || isValidator, anyActive: isValidator || noms.some((x) => validators.find((v) => v.stash === x)?.active) })
		: null
	const rows: [string, React.ReactNode][] = []
	if (behind) rows.push(["Staked behind", isValidator ? <span>Chain validator: {behind}</span> : behind])
	if (bonded > 0n) rows.push(["Rewards go to", payeeWords(staking.payee)])
	if (earning) rows.push(["Status", earning])
	if (unlocking.length) {
		rows.push(["Unlocking", <ul key="u" className="space-y-0.5">{unlocking.map((u, i) => (
			<li key={i}>{amount(u.value)} SILT: {era && u.era <= era.index ? "can be withdrawn now" : era ? `can be withdrawn from round ${u.era} (about ${localTime(roundBeginsMs(era, u.era, now))})` : `at daily reward round ${u.era}`}</li>
		))}</ul>])
	}
	if (!rows.length) return null
	return <div data-account-staking><Panel title="Staking" className="mt-4"><Kv rows={rows} /></Panel></div>
}
