import { describe, expect, it } from "vitest"
import { updatedAgo } from "./Accounts"

describe("updatedAgo", () => {
	const now = 1_000_000_000_000
	it("says how long ago the list was read", () => {
		expect(updatedAgo(now - 20_000, now)).toBe("Updated just now")
		expect(updatedAgo(now - 4 * 60_000, now)).toBe("Updated 4 min ago")
		expect(updatedAgo(now - 59 * 60_000, now)).toBe("Updated 59 min ago")
		expect(updatedAgo(now - 3 * 3600_000 - 5, now)).toBe("Updated 3 h ago")
	})
})
