import { describe, expect, it } from "vitest"
import { safeCaps } from "./wallet"

describe("capabilities() parsing (CON-F1)", () => {
	it("accepts the wallet's real shape, strings like Pallet.method", () => {
		const c = safeCaps({ network: "testnet", specVersion: 504, advanced: false, calls: ["Staking.bond", "SubtensorModule.stake_alpha"] })!
		expect(c.calls).toEqual([{ pallet: "Staking", method: "bond" }, { pallet: "SubtensorModule", method: "stake_alpha" }])
	})
	it("still accepts {pallet, method} objects", () => { expect(safeCaps({ calls: [{ pallet: "A", method: "b" }] })!.calls).toEqual([{ pallet: "A", method: "b" }]) })
	it("drops anything that is not two plain names", () => {
		const c = safeCaps({ calls: ["nodot", ".x", "x.", "a.b.c", "Pallet.me thod", 5, null, "Ok.fine", { pallet: "<b>", method: "x" }] })!
		expect(c.calls).toEqual([{ pallet: "Ok", method: "fine" }])
	})
	it("a reply without a calls array is not a capabilities reply", () => { expect(safeCaps({})).toBeNull(); expect(safeCaps(null)).toBeNull(); expect(safeCaps({ calls: "x" })).toBeNull() })
	it("advanced is true only when it is exactly true", () => { expect(safeCaps({ calls: [], advanced: "yes" })!.advanced).toBe(false); expect(safeCaps({ calls: [], advanced: true })!.advanced).toBe(true) })
})
