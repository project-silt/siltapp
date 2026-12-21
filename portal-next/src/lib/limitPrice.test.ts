import { describe, expect, it } from "vitest"
import { emptyMarket, priceChips, priceText, whyNoOrder } from "./limitPrice"

const p = (n: number, d = 1_000_000_000) => ({ n, d })
describe("limit price helpers", () => {
	it("prices as exact text with at least two decimals", () => {
		expect(priceText(p(250_000_000))).toBe("0.25")
		expect(priceText(p(1_000_000_000))).toBe("1.00")
		expect(priceText(p(123_456_789))).toBe("0.123456789")
		expect(priceText(p(5_000_000_000))).toBe("5.00")
	})
	it("chips: only the prices that exist, in the wallet's order", () => {
		const book = { bids: [{ price: p(240_000_000) }], asks: [{ price: p(260_000_000) }] }
		expect(priceChips(book, p(250_000_000)).map((c) => [c.kind, c.text])).toEqual([["bid", "0.24"], ["ask", "0.26"], ["last", "0.25"]])
		expect(priceChips({ bids: [], asks: [{ price: p(260_000_000) }] }, null).map((c) => c.kind)).toEqual(["ask"])
		expect(priceChips({ bids: [], asks: [] }, null)).toEqual([])
		expect(priceChips(undefined, undefined)).toEqual([])
	})
	it("an empty market: no trades and nobody waiting", () => {
		expect(emptyMarket({ bids: [], asks: [] }, null)).toBe(true)
		expect(emptyMarket({ bids: [], asks: [{}] }, null)).toBe(false)
		expect(emptyMarket({ bids: [], asks: [] }, p(1))).toBe(false)
		expect(emptyMarket(null, null)).toBe(false)
	})
	it("why an order can't be placed, first reason first", () => {
		const ok = { connected: true, unreadable: false, reading: false, amount: 5n, priceTyped: true, price: {}, tooMuch: false }
		expect(whyNoOrder(ok)).toBeUndefined()
		expect(whyNoOrder({ ...ok, connected: false })).toBe("account")
		expect(whyNoOrder({ ...ok, unreadable: true })).toBe("unreadable")
		expect(whyNoOrder({ ...ok, amount: null })).toBe("amount")
		expect(whyNoOrder({ ...ok, priceTyped: false, price: null })).toBe("price")
		expect(whyNoOrder({ ...ok, price: null })).toBe("badPrice")
		expect(whyNoOrder({ ...ok, tooMuch: true })).toBe("tooMuch")
		expect(whyNoOrder({ ...ok, reading: true })).toBe("reading")
	})
})
