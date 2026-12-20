import { describe, expect, it } from "vitest"
import { alphaReturn, combined, heldReturn, siltReturn } from "./holdingReturns"

const G = 1_000_000_000n
const v = (stash: string, commission: number, active: boolean, backing = 100n * G) => ({ stash, commission, active, backing })
describe("holding returns (the wallet's maths)", () => {
	it("SILT already staked: share of the pool after commission", () => {
		// 7200 a day, 1000 staked, I hold 100, 5% commission: 7200 * 0.1 * 0.95 = 684 a day, 6.84% a day
		const r = heldReturn(7200n * G, 1000n * G, 100n * G, 0.05)!
		expect(r.perDay).toBe(684n * G)
		expect(r.pct).toBeCloseTo(6.84, 6)
		expect(heldReturn(0n, 1000n * G, 100n * G, 0)).toBeNull()
		expect(heldReturn(7200n * G, 1000n * G, 0n, 0)).toBeNull()
	})
	it("the pool is never smaller than the holding", () => {
		expect(heldReturn(100n * G, 0n, 50n * G, 0)!.perDay).toBe(100n * G)
	})
	it("behind validators that are not elected: earns nothing until one is", () => {
		const info = { rewardPerDay: 7200n * G, totalStaked: 1000n * G, validators: [v("a", 0.05, false), v("b", 0.1, true)] }
		expect(siltReturn(info, 100n * G, ["a"])).toEqual({ perDay: 0n, pct: 0 })
		expect(siltReturn(info, 0n, ["a"])).toBeNull()
		expect(siltReturn(info, 100n * G, ["a", "b"])!.perDay).toBe(648n * G) // only the elected one's 10% counts
		expect(siltReturn(info, 100n * G, [])!.perDay).toBe(648n * G) // no choice: the stake-weighted average (only b is active)
	})
	it("a subnet token: each stake at its validator's yield, none paid = 0, weighted by size", () => {
		const r = alphaReturn([{ hotkey: "h1", amount: 100n * G }, { hotkey: "h2", amount: 100n * G }], [{ hotkey: "h1", rate: 0.02 }])!
		expect(r.perDay).toBe(2n * G)
		expect(r.pct).toBeCloseTo(0.01, 9)
		expect(alphaReturn([{ hotkey: "h1", amount: 5n * G }], undefined)).toBeNull()
		expect(alphaReturn([], [])).toBeNull()
	})
	it("combined", () => {
		expect(combined([])).toBeNull()
		expect(combined([{ amount: 100n * G, perDay: Number(2n * G) }, { amount: 100n * G, perDay: Number(4n * G) }])!.perDay).toBe(6n * G)
	})
})
