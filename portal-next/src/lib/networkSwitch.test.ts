import { describe, expect, it } from "vitest"
import { siteOfHost, switchUrl } from "./networkSwitch"

describe("switchUrl", () => {
	it("keeps the same page", () => {
		expect(switchUrl("mainnet", "/accounts")).toBe("https://siltapp.io/#/accounts")
		expect(switchUrl("testnet", "/accounts")).toBe("https://testnet.siltapp.io/portal-next/#/accounts")
		expect(switchUrl("mainnet", "/block/12")).toBe("https://siltapp.io/#/block/12")
		expect(switchUrl("testnet", "/trade/2/advanced", "?x=1")).toBe("https://testnet.siltapp.io/portal-next/#/trade/2/advanced?x=1")
	})
	it("goes to the home page when the page isn't on that site", () => {
		expect(switchUrl("mainnet", "/faucet")).toBe("https://siltapp.io/")
		expect(switchUrl("testnet", "/faucet")).toBe("https://testnet.siltapp.io/portal-next/#/faucet")
	})
	it("the home page is the site's home page", () => {
		expect(switchUrl("testnet", "/")).toBe("https://testnet.siltapp.io/portal-next/")
	})
})
describe("siteOfHost", () => {
	it("knows the two public sites only", () => {
		expect(siteOfHost("siltapp.io")).toBe("mainnet")
		expect(siteOfHost("www.siltapp.io")).toBe("mainnet")
		expect(siteOfHost("testnet.siltapp.io")).toBe("testnet")
		expect(siteOfHost("127.0.0.1")).toBeNull()
		expect(siteOfHost("evil.example")).toBeNull()
	})
})
