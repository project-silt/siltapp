import { describe, expect, it } from "vitest"
import { ago, amount, price, formatDaily, humanName, plainParts, plainValue, spanWords, valueText } from "./format"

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
		expect(plainValue("price", { n: 129078744, d: 1000000 })).toContain("129.1")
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

describe("shortSilt and price", () => {
	it("shortens silt_ and 5… addresses the way ADDRESS-WORDING.md shows them", async () => {
		const { shortSilt } = await import("@/silt/siltForm")
		expect(shortSilt("silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M")).toBe("silt_AgQH…eF2M")
		expect(shortSilt("5EPaWxyzxyzxyzxyzxyzxyzxyzxyzxyzxyzxyzxyzkA3Yo")).toBe("5EPaW…kA3Yo")
	})
	it("writes prices with 4 significant digits and big numbers in one compact form", async () => {
		const { price, compact } = await import("@/lib/format")
		expect([2.2777, 0.58322, 1143.88, 0.025443].map((v) => price({ n: Math.round(v * 1e6), d: 1e6 }))).toEqual(["2.278", "0.5832", "1,144", "0.02544"])
		expect(compact(16_640_000n * 1_000_000_000n)).toBe("16.64M")
		expect(compact(32_926n * 1_000_000_000n)).toBe("32.93K")
		expect(compact(1_234_567n * 1_000_000_000n)).toBe("1.23M")
		expect(compact(9_770n * 1_000_000_000n)).toBe("9,770.00")
		expect(amount(7_200n * 1_000_000_000n, { dp: 2 })).toBe("7,200.00") // fixed decimals when dp is given
		expect(amount(1_234_567n * 1_000_000_000n)).toBe("1,234,567")
		expect(price({ n: 1, d: 20 })).toBe("0.05000")
		expect(price({ n: 1, d: 102 })).toBe("0.009804")
		expect(compact(2_117_800_000_000n)).toBe("2,117.80")
		expect(compact(950n * 1_000_000_000n)).toBe("950.00")
	})
})

describe("ago and spanWords", () => {
	const now = 1_000_000_000_000
	it("uses hours up to 48 h, then days", () => {
		expect(ago(now - 5 * 3600e3, now)).toBe("5 h ago")
		expect(ago(now - 47 * 3600e3, now)).toBe("47 h ago")
		expect(ago(now - 49 * 3600e3, now)).toBe("2 days ago")
		expect(ago(now - 5 * 86400e3, now)).toBe("5 days ago")
	})
	it("says how long in words", () => {
		expect(spanWords(30_000)).toBe("under a minute")
		expect(spanWords(12 * 60e3)).toBe("12 min")
		expect(spanWords(5 * 3600e3 + 20 * 60e3)).toBe("5 h 20 m")
		expect(spanWords(3 * 86400e3)).toBe("3 days")
	})
})

import { price as _price, amount as _amount } from "./format"
describe("rounding edges", () => {
	it("price carry below 0.0001", () => expect(_price({ n: 0.000099999, d: 1 })).toBe("0.0₃1000"))
	it("big token amounts are cut off", () => {
		expect(_amount(1_999_999_999_999n * 1_000_000n)).toBe("1.99B")
		expect(_amount(1_200_000_000n * 10n ** 9n)).toBe("1.20B")
	})
})

describe("small values never read zero", () => {
	it("amounts", () => {
		expect(amount(4_900_000n, { dp: 2 })).toBe("0.004")
		expect(amount(12_300n, { dp: 2 })).toBe("0.00001")
		expect(amount(0n, { dp: 2 })).toBe("0.00")
		expect(amount(1_234_000_000n, { dp: 2 })).toBe("1.23")
	})
	it("daily yield", () => {
		expect(formatDaily(0.0049 * 365 / 100)).toBe("≈ 0.004% a day")
		expect(formatDaily(0.0244)).toBe("≈ 0.006% a day")
		expect(formatDaily(324)).toBe("≈ 88.77% a day")
		expect(formatDaily(0)).toBe("≈ 0.00% a day")
	})
})
