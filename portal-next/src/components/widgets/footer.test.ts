import { describe, expect, it } from "vitest"
import { networkStatus } from "./SiteFooter"

describe("network status line", () => {
	const o = { error: null, best: 412_881, ageMs: 3000, label: "Silt mainnet", offset: 0 }
	it("running, with the latest block and its age", () => expect(networkStatus(o)).toBe("Silt mainnet is running. Latest block #412,881, 3 s ago."))
	it("just now", () => expect(networkStatus({ ...o, ageMs: 500 })).toBe("Silt mainnet is running. Latest block #412,881, just now."))
	it("shows the network's own block number (with the first chain's offset)", () => expect(networkStatus({ ...o, best: 100, offset: 400_000 })).toContain("#400,100"))
	it("says so when blocks stop", () => expect(networkStatus({ ...o, ageMs: 5 * 60_000 })).toBe("Silt mainnet: no new block for 5 min. Latest block #412,881."))
	it("connecting and unreachable", () => {
		expect(networkStatus({ ...o, best: null, ageMs: null })).toBe("Connecting to Silt mainnet…")
		expect(networkStatus({ ...o, error: "x" })).toBe("Can’t reach Silt mainnet right now. Last block seen: #412,881.")
	})
})
