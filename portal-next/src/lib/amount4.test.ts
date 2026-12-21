import { describe, expect, it } from "vitest"
import { amount4 } from "./format"

describe("amount4 never rounds up", () => {
	it("0.099999999 is 0.0999, not 0.1000", () => expect(amount4(99_999_999n)).toBe("0.0999"))
	it("a little over a round number stays", () => expect(amount4(1_000_050_000n)).toBe("1.0000"))
	it("exact amounts are unchanged", () => { expect(amount4(5_210_400_000_000n)).toBe("5,210.4000"); expect(amount4(0n)).toBe("0.0000"); expect(amount4(null)).toBe("—") })
})
