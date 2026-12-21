import { describe, expect, it } from "vitest"
import { countAt, countable } from "./countText"

describe("countText", () => {
	it("counts between two amounts with the same wording", () => {
		expect(countable("1,000.00 SILT", "1,250.00 SILT")).toBe(true)
		expect(countAt("1,000.00 SILT", "1,250.00 SILT", 0)).toBe("1,000.00 SILT")
		expect(countAt("1,000.00 SILT", "1,250.00 SILT", 0.5)).toBe("1,125.00 SILT")
		expect(countAt("1,000.00 SILT", "1,250.00 SILT", 1)).toBe("1,250.00 SILT")
	})
	it("keeps decimals and does not count when the words change", () => {
		expect(countAt("0.0100", "0.0300", 0.5)).toBe("0.0200")
		expect(countable("12 s ago", "1 m ago")).toBe(false)
		expect(countable("—", "12.00")).toBe(false)
		expect(countable("5.00", "5.00")).toBe(false)
	})
	it("leaves a figure that did not change alone", () => {
		expect(countAt("#400,001 · 5.00", "#400,002 · 7.00", 0.5)).toBe("#400,002 · 6.00")
	})
})
