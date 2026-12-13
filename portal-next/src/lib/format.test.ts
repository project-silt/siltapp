import { describe, expect, it } from "vitest"
import { humanName, plainParts, plainValue, valueText } from "./format"

describe("plainValue", () => {
	it("shows grains as tokens under amount-like keys", () => {
		expect(plainValue("amount", "109490302")).toBe("0.1094")
		expect(plainValue("refunded", 10_000_000n)).toBe("0.01")
	})
	it("shows ids as numbers and netuids as SN", () => {
		expect(plainValue("offer_id", "1301910")).toBe("#1,301,910")
		expect(plainValue("netuid", 4)).toBe("SN4")
	})
	it("turns a price fraction into a price", () => {
		expect(plainValue("price", { n: 129078744, d: 1000000 })).toContain("129.08")
	})
	it("shortens long hex and addresses, never returns raw JSON for them", () => {
		expect(plainValue("hash", "0x" + "ab".repeat(32))).toMatch(/^0xabababab…/)
		expect(plainValue("who", "5EEjPMtaAQxQwH8QDVZgrEMR1obesgxGjeYAU3Mh4UC6GN3R")).toContain("…")
	})
})

describe("plainParts and names", () => {
	it("makes one readable line", () => {
		expect(plainParts({ offer_id: "5", amount: "1000000000" })).toBe("order id #5 · amount 1")
	})
	it("humanises event names", () => {
		expect(humanName("OfferUpdated")).toBe("Order updated")
		expect(humanName("force_batch")).toBe("Force batch")
	})
})

describe("valueText", () => {
	it("never cuts a value that is within the limit", () => {
		const s = valueText({ a: "x".repeat(300) }, 10_000, true)
		expect(s.endsWith("}")).toBe(true)
	})
})
