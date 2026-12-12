import { describe, expect, it } from "vitest"
import { legacyHash } from "./legacyHash"

describe("old-style hashes", () => {
	it("are rewritten to this portal's routes", () => {
		expect(legacyHash("#account/5Fh3")).toBe("#/account/5Fh3")
		expect(legacyHash("#tx/0xabc")).toBe("#/tx/0xabc")
		expect(legacyHash("#block/412600")).toBe("#/block/412600")
		expect(legacyHash("#subnet/3")).toBe("#/subnets/3")
		expect(legacyHash("#explorer")).toBe("#/explorer")
		expect(legacyHash("#portfolio/5Fh3")).toBe("#/account/5Fh3")
		expect(legacyHash("#portfolio")).toBe("#/portfolio")
		expect(legacyHash("#trade/1/advanced")).toBe("#/trade/1/advanced")
	})
	it("leave this portal's own hashes alone", () => {
		expect(legacyHash("#/account/5Fh3")).toBeNull()
		expect(legacyHash("")).toBeNull()
		expect(legacyHash("#")).toBeNull()
	})
})
