// When a stake starts earning, in reward rounds (the chain's "eras"; people only ever see "round"). One round lasts 24 hours.
// The validators for the next round are set during the last 4 hours of a round, so SILT staked then waits one more round. The chain says which
// round that is (a nomination's submitted_in + 1, or CurrentEra + 1 for more stake), so nothing here guesses from the clock.
// These strings are the same in Silt Wallet (Lee's wording).
export type Round = { index: number; startMs: number | null; lengthMs: number }

/** The viewer's local time, "Dec 20, 6:00 PM CST". */
export const localTime = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })

/** When `round` begins (ms), counted from the active round; "late" means the next round's line-up was already set when the stake was made. */
export function roundStart(era: Round, round: number, now: number) {
	return { beginsMs: (era.startMs ?? now) + (round - era.index) * era.lengthMs, late: round > era.index + 1 }
}

/** Lee's confirmation after staking: a first stake, or more added to an existing one. */
/** `round` is the chain's answer: submitted_in + 1 for a first stake, CurrentEra + 1 for more stake. */
export function stakedNote(o: { added: boolean; amountText: string; era: Round; round: number; now: number }) {
	const f = roundStart(o.era, o.round, o.now)
	if (o.added) return `Added. The extra ${o.amountText} SILT starts earning in round ${o.round}. The rest keeps earning.`
	return f.late
		? `Staked. This round’s line-up is already set, so your stake starts earning in round ${o.round}, which begins at about ${localTime(f.beginsMs)}.`
		: `Staked. Your stake starts earning in round ${o.round}, which begins at about ${localTime(f.beginsMs)}. Each round lasts 24 hours, and its rewards are paid after it ends.`
}

/** Portfolio status line for a stake. `nominatedIn` is the round the validators were chosen in; null when the chain has no choice on record. */
export function stakeStatus(o: { era: Round; now: number; nominatedIn: number | null; anyActive: boolean; hasChoice: boolean }) {
	if (!o.hasChoice) return null
	if (!o.anyActive) return "Not earning this round: none of your validators is active. You can choose another."
	if (o.nominatedIn === null) return null
	const start = o.nominatedIn + 1
	if (o.era.index >= start) return `Earning since round ${start}`
	// The round the chain itself will count it from (submitted_in + 1), not a guess from the clock: someone who staked early in a round
	// is already in the next round's line-up even when the last 4 hours have begun.
	const beginsMs = (o.era.startMs ?? o.now) + (start - o.era.index) * o.era.lengthMs
	return `Starts earning in round ${start} (about ${localTime(beginsMs)})`
}

/**
 * For someone staked and waiting on a first reward: when round N's reward is paid (after that round ends). N is the round the chain counts the
 * stake from (submitted_in + 1), the same number as everywhere else. Nothing is said once there are rewards, when they can't be known
 * (`hasRewards` null: no reward history), or when that round has already ended.
 */
export function firstRewardNote(o: { era: Round; now: number; nominatedIn: number | null; staked: boolean; hasRewards: boolean | null }) {
	if (!o.staked || o.nominatedIn === null || o.hasRewards !== false) return null
	const round = o.nominatedIn + 1
	const endsMs = (o.era.startMs ?? o.now) + (round - o.era.index + 1) * o.era.lengthMs
	if (endsMs <= o.now) return null
	return `Rewards for round ${round} are paid after it ends, at about ${localTime(endsMs)}.`
}

export const UNSTAKE_NOTE = "Unstaking is instant. This round’s reward is paid only on what stayed staked the whole round."
export const RESTAKE_NOTE = "On: rewards are added to your stake and earn too. Off: rewards go to your free balance. You can change this any time; it only affects future payouts."
