import { readFileSync, writeFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { amountReturn, networkYearly } from "@silt/lib/return-now.mjs"
import { amount, formatDaily, isHighDaily } from "./format"

// Shared with Silt Wallet: portal/lib/return-now-vectors.json. `UPDATE_VECTORS=1 pnpm vitest run src/lib/returnNow.test.ts` rewrites the "expect" parts.
const FILE = new URL("../../../portal/lib/return-now-vectors.json", import.meta.url)
const G = 1_000_000_000n
const V = (stash: string, commission: number, backing: string, active = true) => ({ stash, commission, backing, active })
const real = (v: any) => ({ ...v, backing: BigInt(v.backing) })

const INPUTS = [
	{ name: "little staked, no commission", rewardPerDay: `${7200n * G}`, totalStaked: `${1000n * G}`, validators: [V("a", 0, `${1000n * G}`)], amount: null, picks: [] },
	{ name: "100,000 staked, 5% commission, 500 SILT in", rewardPerDay: `${7200n * G}`, totalStaked: `${100_000n * G}`, validators: [V("a", 0.05, `${100_000n * G}`)], amount: `${500n * G}`, picks: ["a"] },
	{ name: "5,000,000 staked, 10% commission, 1,000 SILT in", rewardPerDay: `${7200n * G}`, totalStaked: `${5_000_000n * G}`, validators: [V("a", 0.1, `${5_000_000n * G}`)], amount: `${1000n * G}`, picks: ["a"] },
	{ name: "a billion staked: under 0.01% a day cuts off, never rounds up", rewardPerDay: `${7200n * G}`, totalStaked: `${1_000_000_000n * G}`, validators: [V("a", 0, `${1_000_000_000n * G}`)], amount: `${100n * G}`, picks: [] },
	{ name: "tiny amount: SILT a day under 1 SILT shows 4 decimals", rewardPerDay: `${7200n * G}`, totalStaked: `${5_000_000n * G}`, validators: [V("a", 0, `${5_000_000n * G}`)], amount: `${10n * G}`, picks: ["a"] },
	{ name: "two chosen validators: plain mean of their commissions (2% and 8% = 5%)", rewardPerDay: `${7200n * G}`, totalStaked: `${200_000n * G}`, validators: [V("a", 0.02, `${190_000n * G}`), V("b", 0.08, `${10_000n * G}`)], amount: `${1000n * G}`, picks: ["a", "b"] },
	{ name: "none chosen: stake-weighted average commission (190k at 2%, 10k at 8% = 2.3%)", rewardPerDay: `${7200n * G}`, totalStaked: `${200_000n * G}`, validators: [V("a", 0.02, `${190_000n * G}`), V("b", 0.08, `${10_000n * G}`)], amount: `${1000n * G}`, picks: [] },
	{ name: "waiting validators are left out of the average", rewardPerDay: `${7200n * G}`, totalStaked: `${200_000n * G}`, validators: [V("a", 0.02, `${200_000n * G}`), V("w", 0.5, `${50_000n * G}`, false)], amount: `${1000n * G}`, picks: [] },
	{ name: "nothing staked yet: no network figure", rewardPerDay: `${7200n * G}`, totalStaked: "0", validators: [], amount: `${100n * G}`, picks: [] },
]
const compute = (i: (typeof INPUTS)[number]) => {
	const vs = i.validators.map(real)
	const ny = networkYearly({ rewardPerDay: BigInt(i.rewardPerDay), totalStaked: BigInt(i.totalStaked), validators: vs })
	const ar = i.amount ? amountReturn({ rewardPerDay: BigInt(i.rewardPerDay), totalStaked: BigInt(i.totalStaked), amount: BigInt(i.amount), validators: vs, picks: i.picks }) : null
	return {
		networkDaily: formatDaily(ny), networkHighTip: isHighDaily(ny),
		amountPerDay: ar ? `≈ ${amount(ar.perDay, { dp: ar.perDay < 1_000_000_000n ? 4 : 2, min: 2 })} SILT a day now` : null,
		amountDaily: ar ? formatDaily(ar.yearly, " a day") : null, amountHighTip: ar ? isHighDaily(ar.yearly) : null,
	}
}

describe("Return now vectors (shared with Silt Wallet)", () => {
	if (process.env.UPDATE_VECTORS) {
		it("writes the vectors", () => {
			const out = { about: "Return now on the Stake page. Amounts are grains (1 SILT = 1e9) as strings; commissions are fractions. Daily = yearly/365. Source: portal/lib/return-now.mjs, portal-next/src/lib/format.ts (formatDaily, amount). 'networkDaily' is the whole-network figure, the 'amount…' fields are for the typed amount.", cases: INPUTS.map((i) => ({ ...i, expect: compute(i) })) }
			writeFileSync(FILE, JSON.stringify(out, null, "\t") + "\n")
		})
		return
	}
	const file = JSON.parse(readFileSync(FILE, "utf8"))
	it("has every case", () => expect(file.cases.length).toBe(INPUTS.length))
	for (const c of file.cases) it(c.name, () => expect(compute(c)).toEqual(c.expect))
})
