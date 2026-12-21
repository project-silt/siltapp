import { describe, expect, it } from "vitest"
import { legacyHash, v1Redirect } from "./legacyHash"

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

describe("shared mining-era explorer links", () => {
	const LAUNCH = "../v1/#explorer", NOW = "../#explorer"
	const at = "https://siltapp.io/"
	const hash = "0x" + "ab".repeat(32)
	it("go to /v1/ with the hash kept, only with the launch config", () => {
		expect(v1Redirect("#explorer/" + hash, LAUNCH, at)).toBe("/v1/#explorer/" + hash)
		expect(v1Redirect("#explorer/243902", LAUNCH, at)).toBe("/v1/#explorer/243902")
		expect(v1Redirect("#transaction/" + hash, LAUNCH, at)).toBe("/v1/#transaction/" + hash)
		expect(v1Redirect("#explorer/" + hash, NOW, at)).toBeNull()
	})
	it("also from a portal that is not at the root", () => {
		expect(v1Redirect("#explorer/5", LAUNCH, "https://siltapp.io/portal-next/")).toBe("/v1/#explorer/5")
	})
	it("never takes over this portal's own routes", () => {
		for (const h of ["", "#", "#/explorer", "#/explorer/5", "#explorer", "#explorer/", "#network", "#accounts", "#search/5", "#trade/1", "#account/5abc", "#block/12", "#tx/0x1", "#subnets/3", "#subnets/recorded/x", "#localnet", "#/transaction/1", "#explorerx/5", "#stake"])
			expect(v1Redirect(h, LAUNCH, at), h).toBeNull()
	})
})
