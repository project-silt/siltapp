import { describe, expect, it } from "vitest"
import { pageTitle } from "./usePageTitle"

describe("pageTitle", () => {
	it("names the page", () => {
		expect(pageTitle("/stake")).toBe("Stake · Siltapp")
		expect(pageTitle("/block/1")).toBe("Block #1 · Siltapp")
		expect(pageTitle("/block/12345")).toBe("Block #12,345 · Siltapp")
		expect(pageTitle("/subnets/4")).toBe("Subnet 4 · Siltapp")
		expect(pageTitle("/trade/2/advanced")).toBe("Advanced trade · Subnet 2 · Siltapp")
		expect(pageTitle("/nope")).toBe("Page not found · Siltapp")
		expect(pageTitle("/faucet", true)).toBe("Get test SILT · Siltapp")
		expect(pageTitle("/faucet", false)).toBe("Page not found · Siltapp")
	})
})
