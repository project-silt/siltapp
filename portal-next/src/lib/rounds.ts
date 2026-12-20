// When a stake starts earning, in reward rounds (the chain's "eras"; people only ever see "round"). One round lasts 24 hours.
// The validators for the next round are set during the last 4 hours of a round, so SILT staked then waits one more round.
// These strings are the same in Silt Wallet (Lee's wording).
export const LINEUP_LOCK_MS = 4 * 3600e3
export type Round = { index: number; startMs: number | null; lengthMs: number }

/** The viewer's local time, "Dec 20, 6:00 PM CST". */
export const localTime = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })

/** The first round a stake made at `now` counts in, when it begins (ms), and whether it was made after the next round's line-up was set. */
export function firstRound(era: Round, now: number) {
	const end = (era.startMs ?? now) + era.lengthMs
	const late = end - now <= LINEUP_LOCK_MS
	return { round: era.index + (late ? 2 : 1), beginsMs: end + (late ? era.lengthMs : 0), late }
}

/** Lee's confirmation after staking: a first stake, or more added to an existing one. */
export function stakedNote(o: { added: boolean; amountText: string; era: Round; now: number }) {
	const f = firstRound(o.era, o.now)
	if (o.added) return `Added. The extra ${o.amountText} SILT starts earning in round ${f.round}. The rest keeps earning.`
	return f.late
		? `Staked. This round’s line-up is already set, so your stake starts earning in round ${f.round}, which begins at about ${localTime(f.beginsMs)}.`
		: `Staked. Your stake starts earning in round ${f.round}, which begins at about ${localTime(f.beginsMs)}. Each round lasts 24 hours, and its rewards are paid after it ends.`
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

export const UNSTAKE_NOTE = "Unstaking is instant. This round’s reward is paid only on what stayed staked the whole round."
export const RESTAKE_NOTE = "On: rewards are added to your stake and earn too. Off: rewards go to your free balance. You can change this any time; it only affects future payouts."
