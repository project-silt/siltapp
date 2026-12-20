import { describe, expect, it } from "vitest"
import { confirmedAt } from "./confirmed"

const blocks = [{ height: 100, time: 1_000_000 }, { height: 99, time: 997_000 }, { height: 98, time: 994_000 }]
describe("confirmedAt", () => {
	it("uses the confirmed block's own time", () => expect(confirmedAt(98, 100, blocks)).toBe(994_000))
	it("when the block is older than the list, estimates from the newest block", () => expect(confirmedAt(60, 100, blocks)).toBe(1_000_000 - 40 * 3000))
	it("knows nothing without a list", () => { expect(confirmedAt(98, 100, null)).toBeNull(); expect(confirmedAt(98, undefined, blocks)).toBeNull() })
})
