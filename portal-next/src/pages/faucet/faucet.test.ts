import { describe, expect, it } from "vitest"
import { nextUtcDay, readAnswer } from "./Faucet"

describe("faucet answers", () => {
	const now = Date.UTC(2026, 11, 20, 3, 30)
	it("next UTC midnight", () => expect(nextUtcDay(now)).toBe(Date.UTC(2026, 11, 21)))
	it("sent", () => expect(readAnswer(200, { ok: true, amount: 10, block: "0xab", address: "5Abc" }, now)).toEqual({ kind: "sent", amount: 10, block: "0xab", address: "5Abc" }))
	it("a daily refusal keeps the faucet's reason and says when claiming opens", () => {
		const r = readAnswer(429, { ok: false, error: "this address already had test SILT today (UTC)" }, now)
		expect(r.kind).toBe("refused")
		expect((r as any).text).toMatch(/^Not sent: this address already had test SILT today \(UTC\)\. You can claim again after .+\.$/)
	})
	it("other refusals give the reason only", () => expect(readAnswer(503, { ok: false, error: "the faucet is nearly empty; ask in the Silt channel" }, now)).toEqual({ kind: "refused", text: "Not sent: the faucet is nearly empty; ask in the Silt channel." }))
	it("no JSON at all", () => expect((readAnswer(502, null, now) as any).text).toBe("Not sent: the faucet answered with an error (HTTP 502); try again in a minute."))
})
