// What each staked holding earns a day on Portfolio: the same maths and words as Silt Wallet 4.4.3 (silt/holdingReturns.ts, chain/stakeReturn.ts).
// SILT: the Stake page's sum for the SILT already staked (it is already in the pool). A subnet token: its validator's daily yield at the
// subnet's last payout, after the validator's take. No yearly figures are shown.
import { avgCommission } from "@silt/lib/return-now.mjs"

export type Held = { key: string; amount: bigint; perDay: number }
export type HoldingReturn = { pct: number; perDay: bigint }

export const HOLDING_TIP = "Worked out from the last payout and today’s stake, after the validator’s commission or take. It changes as stake changes; it isn’t a promise."

/** SILT already staked: the daily reward × its share of the pool (it is in the pool), after commission. */
export function heldReturn(rewardPerDay: bigint, totalStaked: bigint, held: bigint, commission: number): HoldingReturn | null {
	if (!(held > 0n) || !(rewardPerDay > 0n)) return null
	const pool = totalStaked > held ? totalStaked : held
	const perDay = ((Number(rewardPerDay) * Number(held)) / Number(pool)) * (1 - commission)
	return { perDay: BigInt(Math.round(perDay)), pct: perDay / Number(held) }
}

/** The account's SILT stake behind the validators it chose. None of them elected this round: it earns nothing until one is. */
export function siltReturn(info: { rewardPerDay: bigint; totalStaked: bigint; validators: any[] }, active: bigint, targets: string[]): HoldingReturn | null {
	const chosen = targets.map((s) => info.validators.find((v) => v.stash === s)).filter(Boolean)
	if (chosen.length && chosen.every((v) => !v.active)) return active > 0n ? { perDay: 0n, pct: 0 } : null
	const elected = chosen.filter((v) => v.active)
	const commission = elected.length ? elected.reduce((x, v) => x + v.commission, 0) / elected.length : avgCommission(info.validators)
	return heldReturn(info.rewardPerDay, info.totalStaked, active, commission)
}

/** A subnet token: each stake behind a validator earns that validator's daily yield (a fraction); one the last payout didn't pay earns nothing. */
export function alphaReturn(stakes: { hotkey: string; amount: bigint }[], rates: { hotkey: string; rate: number }[] | undefined): HoldingReturn | null {
	if (!rates) return null
	const parts = stakes.filter((s) => s.amount > 0n).map((s) => ({ amount: s.amount, perDay: (rates.find((r) => r.hotkey === s.hotkey)?.rate ?? 0) * Number(s.amount) }))
	return combined(parts)
}

/** Several together: their daily return over their total, so weighted by size. */
export function combined(parts: { amount: bigint; perDay: number }[]): HoldingReturn | null {
	const amount = parts.reduce((s, p) => s + p.amount, 0n)
	if (!(amount > 0n)) return null
	const perDay = parts.reduce((s, p) => s + p.perDay, 0)
	return { perDay: BigInt(Math.round(perDay)), pct: perDay / Number(amount) }
}
