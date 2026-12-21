import { describe, expect, it, vi } from "vitest"
import { makeSafeRpc, SAFE_METHODS } from "./chain"

describe("the safe RPC wrapper", () => {
	it("refuses anything that is not a listed read, before it is sent", async () => {
		const call = vi.fn(async () => "x")
		const rpc = makeSafeRpc({ call })
		for (const m of ["author_submitExtrinsic", "author_submitAndWatchExtrinsic", "system_unsafe", "state_subscribeStorage", "rpc_methods"]) await expect(rpc(m)).rejects.toThrow(/does not call/)
		expect(call).not.toHaveBeenCalled()
		await expect(rpc("chain_getFinalizedHead")).resolves.toBe("x")
		expect(call).toHaveBeenCalledTimes(1)
	})
	it("lists no author_ method and only reads", () => { for (const m of SAFE_METHODS) expect(/^(state|chain|system)_(get|query)|^system_(chain|health)$/.test(m)).toBe(true) })
	it("keeps one read in flight at a time", async () => {
		let live = 0, peak = 0
		const rpc = makeSafeRpc({ call: async () => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live--; return 1 } })
		await Promise.all([rpc("chain_getBlockHash"), rpc("chain_getBlockHash"), rpc("chain_getBlockHash")])
		expect(peak).toBe(1)
	})
})
