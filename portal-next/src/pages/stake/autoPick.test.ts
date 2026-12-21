import { describe, expect, it } from "vitest"
import { autoPick } from "./autoPick"

const v = (stash: string, o: Partial<{ active: boolean; blocked: boolean; commission: number; backing: bigint }> = {}) => ({ stash, active: true, blocked: false, commission: 0.05, backing: 100n, ...o })

describe("autoPick", () => {
	it("skips validators that are not taking nominations", () => {
		expect(autoPick([v("a", { blocked: true }), v("b")]).map((x) => x.stash)).toEqual(["b"])
	})
	it("puts active ones first, then lowest commission, then lowest backing", () => {
		const list = [v("w", { active: false, commission: 0 }), v("hi", { commission: 0.1 }), v("big", { commission: 0.02, backing: 900n }), v("small", { commission: 0.02, backing: 10n })]
		expect(autoPick(list).map((x) => x.stash)).toEqual(["small", "big", "hi", "w"])
	})
	it("stops at the maximum", () => {
		const list = Array.from({ length: 20 }, (_, i) => v("v" + String(i).padStart(2, "0"), { commission: i / 100 }))
		expect(autoPick(list, 16)).toHaveLength(16)
		expect(autoPick(list, 16)[0]!.stash).toBe("v00")
	})
	it("does not change the list it is given", () => {
		const list = [v("b", { commission: 0.1 }), v("a", { commission: 0.01 })]
		autoPick(list)
		expect(list.map((x) => x.stash)).toEqual(["b", "a"])
	})
})
