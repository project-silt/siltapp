// The page's half of "Pay out now", on the mock chain: what the page hands to the wallet, and when the button exists.
//   serve a pnpm build:test build, then: node scripts/payout-check.mjs http://127.0.0.1:4174/
import { chromium } from "playwright-core"
import { describe } from "../../portal/lib/describe.mjs"
import { checkRequest } from "../../portal/data/mock-wallet.mjs"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const fresh = async () => {
	const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	// record every request the page hands to the wallet, exactly as sent
	await p.evaluate(() => {
		const w = window.injectedWeb3["silt-wallet"], enable = w.enable
		w.enable = async () => { const inj = await enable.call(w), s = inj.silt, submit = s.submit; s.submit = (req, cb) => { (window.__calls ||= []).push(JSON.parse(JSON.stringify(req))); return submit.call(s, req, cb) }; return inj }
	})
	await p.getByRole("button", { name: /Connect/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500); await p.goto(base + "#/stake"); await p.waitForTimeout(3500)
	return p
}
const calls = (p) => p.evaluate(() => window.__calls ?? [])

// fixture (portal/data/mock.mjs): this account's rounds. 11 paid, 10 unpaid but 2 days old, 9 paid, 7 unpaid and 5 days old (active round 12).
console.log("-- 1. one round unpaid for more than 2 days: the call the page hands to the wallet")
{
	const p = await fresh()
	const rows = await p.locator("main table tbody tr").allInnerTexts()
	console.log("   rounds shown:", rows.map((r) => r.replace(/\s+/g, " ").slice(0, 70)).join(" | "))
	ok(await p.getByRole("button", { name: "Pay out now" }).count() === 1, "exactly one Pay out now button, for the round unpaid more than 2 days")
	await p.getByRole("button", { name: "Pay out now" }).click(); await p.waitForTimeout(700)
	const sent = await calls(p)
	console.log("   request handed to the wallet:", JSON.stringify(sent))
	ok(sent.length === 1, "one request")
	const call = sent[0]?.call
	ok(call?.pallet === "Staking" && call?.method === "payout_stakers", "pallet and method are Staking.payout_stakers")
	ok(JSON.stringify(Object.keys(call?.args ?? {}).sort()) === JSON.stringify(["era", "validator_stash"]), "arguments are exactly validator_stash and era: " + Object.keys(call?.args ?? {}).join(", "))
	ok(call?.args?.era === 7, "the round is 7, the only round unpaid for more than 2 days (era " + call?.args?.era + ")")
	ok(/^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(call?.args?.validator_stash ?? ""), "validator_stash is a Silt address: " + call?.args?.validator_stash)
	ok(sent[0]?.address === "5Fh3pXq9LmMockMainAccountxxxxxxxxxxxxxxxxxxxxxxx", "the request names the connected account as signer")
	ok(checkRequest(call) === null, "the wallet's own allow-list check accepts it (checkRequest)")
	const d = describe(call, [])
	console.log("   decoded:", JSON.stringify(d), "| wallet prompt text:", (await p.locator(".mock-wallet").innerText()).replace(/\s+/g, " ").slice(0, 160))
	ok(d.kind === "Claim reward" && /Round 7\b/.test(d.summary), "decodes as a payout of round 7: " + d.summary)
	ok(d.summary.includes(call.args.validator_stash.slice(0, 5)), "…for that validator")
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(2500)
	ok(await p.getByRole("button", { name: "Pay out now" }).count() === 0, "after round 7 is paid the button is gone, though round 10 is still unpaid (2 days old: not late enough)")
	ok((await calls(p)).length === 1, "no other request was sent")
}
console.log("-- 2. button absent when no round is more than 2 days late")
{
	const p = await fresh()
	await p.getByRole("button", { name: "Pay out now" }).click(); await p.waitForTimeout(500)
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(2500)
	const t = await p.locator("main").innerText()
	ok(/10/.test(t) && await p.getByRole("button", { name: "Pay out now" }).count() === 0, "rounds 9, 11 (paid) and 10 (unpaid, only 2 days old) give no button")
}
console.log("-- 3. a double click sends one request")
{
	const p = await fresh()
	await p.getByRole("button", { name: "Pay out now" }).dblclick(); await p.waitForTimeout(900)
	ok((await calls(p)).length === 1, "double click: " + (await calls(p)).length + " request handed to the wallet")
	ok(await p.locator(".mock-wallet").count() === 1, "one wallet prompt is open")
}
await b.close()
console.log(bad ? `FAIL: ${bad}` : "all ok")
process.exit(bad ? 1 : 0)
