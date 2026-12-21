// "Where rewards go" on Portfolio and Stake for an account that already stakes, on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/rewards-choice.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const SHOTS = process.argv[3]
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w = 1280, init) => {
	const ctx = await b.newContext({ viewport: { width: w, height: 1000 } })
	if (init) await ctx.addInitScript(init)
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p
}
const connect = async (p) => {
	await p.getByRole("button", { name: /^Connect$/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).filter({ hasNotText: /Get test/ }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
}
const go = async (p, hash) => { await p.goto(base + hash); await p.waitForTimeout(1500); await connect(p); await p.goto(base + hash); await p.waitForTimeout(4000) }
const panel = (p) => p.locator("[data-rewards-choice]")
{
	const p = await open(1280); await go(p, "#/portfolio")
	ok(await panel(p).count() === 1, "Portfolio: a 'Where rewards go' panel for an account that stakes")
	ok(/Right now:\s*Added to your stake \(compounds\)/.test((await panel(p).innerText()).replace(/\s+/g, " ")), "it says the current choice in words")
	ok(await p.locator('input[name="where-rewards-go"]:checked').count() === 1, "one choice is selected")
	ok(await p.getByRole("button", { name: "Save this choice" }).count() === 0, "no Save until something changes")
	if (SHOTS) await p.screenshot({ path: SHOTS + "/rewards-portfolio-1280.png", fullPage: true })
	await p.getByLabel(/Pay to my free balance/).check(); await p.waitForTimeout(300)
	ok(/This changes where rewards go for all 300\.0000 SILT staked from this account\./.test(await panel(p).innerText()), "changing says what it covers: all 300.0000 SILT staked from this account")
	await p.getByRole("button", { name: "Save this choice" }).click(); await p.waitForTimeout(600)
	ok(await p.locator(".mock-wallet-body").count() > 0, "Save asks the wallet")
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(4500)
	ok(/Right now:\s*Paid to your free balance/.test((await panel(p).innerText()).replace(/\s+/g, " ")), "after approval the panel shows Paid to your free balance")
}
{
	const p = await open(1280); await go(p, "#/stake")
	ok(await panel(p).count() === 1, "Stake: the same panel sits outside the form for an account that stakes")
	ok(!(await p.locator('input[name="payee"]').count()), "and the form no longer carries a second copy of the choice")
	await p.getByRole("tab", { name: /Unstake/ }).click().catch(() => {}); await p.waitForTimeout(300)
	ok(await panel(p).count() === 1, "it stays when Unstake is chosen")
}
{
	const p = await open(1280, () => { globalThis.__SILT_MOCK_BONDED = 0 }); await go(p, "#/stake")
	ok(await panel(p).count() === 0 && await p.locator('input[name="payee"]').count() === 2, "a first stake: no panel; the choice stays in the form")
	const q = await open(1280, () => { globalThis.__SILT_MOCK_BONDED = 0 }); await go(q, "#/portfolio")
	ok(await panel(q).count() === 0, "Portfolio: nothing staked, no panel")
}
if (SHOTS) { const p = await open(390); await go(p, "#/portfolio"); await panel(p).scrollIntoViewIfNeeded(); await p.screenshot({ path: SHOTS + "/rewards-portfolio-390.png" }) }
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
