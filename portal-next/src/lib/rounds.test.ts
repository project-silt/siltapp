import { describe, expect, it } from "vitest"
import { roundStart, stakedNote, stakeStatus } from "./rounds"

const H = 3600e3
const era = { index: 12, startMs: Date.UTC(2026, 11, 19, 12), lengthMs: 24 * H }
const at = (hoursIn: number) => era.startMs + hoursIn * H

describe("rounds", () => {
	it("a round's start and whether the line-up was already set", () => {
		expect(roundStart(era, 13, at(3))).toEqual({ beginsMs: era.startMs + 24 * H, late: false })
		expect(roundStart(era, 14, at(21))).toEqual({ beginsMs: era.startMs + 48 * H, late: true })
	})
	it("says it the way Lee worded it, with the round the chain gave", () => {
		expect(stakedNote({ added: false, amountText: "5.00", era, round: 13, now: at(3) })).toMatch(/^Staked\. Your stake starts earning in round 13, which begins at about .+\. Each round lasts 24 hours, and its rewards are paid after it ends\.$/)
		expect(stakedNote({ added: false, amountText: "5.00", era, round: 14, now: at(21) })).toMatch(/^Staked\. This round’s line-up is already set, so your stake starts earning in round 14, which begins at about .+\.$/)
		expect(stakedNote({ added: true, amountText: "2.50", era, round: 13, now: at(3) })).toBe("Added. The extra 2.50 SILT starts earning in round 13. The rest keeps earning.")
	})
	it("Portfolio status", () => {
		const base = { era, now: at(5), hasChoice: true, anyActive: true }
		expect(stakeStatus({ ...base, nominatedIn: 12 })).toMatch(/^Starts earning in round 13 \(about .+\)$/)
		// staked early in round 12 and now in its last 4 hours: it still starts in round 13 (the clock rule would say 14)
		expect(stakeStatus({ ...base, now: at(21), nominatedIn: 12 })).toMatch(/^Starts earning in round 13 \(about .+\)$/)
		expect(stakeStatus({ ...base, now: at(21), nominatedIn: 13 })).toMatch(/^Starts earning in round 14 \(about .+\)$/)
		expect(stakeStatus({ ...base, nominatedIn: 11 })).toBe("Earning since round 12")
		expect(stakeStatus({ ...base, nominatedIn: 3 })).toBe("Earning since round 4")
		expect(stakeStatus({ ...base, nominatedIn: 11, anyActive: false })).toBe("Not earning this round: none of your validators is active. You can choose another.")
		expect(stakeStatus({ ...base, nominatedIn: null })).toBeNull()
		expect(stakeStatus({ ...base, nominatedIn: 11, hasChoice: false })).toBeNull()
	})
})
