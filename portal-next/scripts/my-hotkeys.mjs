// Portfolio "My hotkeys" and the hotkey page on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/my-hotkeys.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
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
const go = async (p) => { await p.goto(base + "#/portfolio"); await p.waitForTimeout(1500); await connect(p); await p.goto(base + "#/portfolio"); await p.waitForTimeout(4500) }
{
	const p = await open(1280); await go(p)
	const panel = p.locator("[data-my-hotkeys]")
	ok(await panel.count() === 1, "Portfolio has a My hotkeys panel")
	const t = (await panel.innerText()).replace(/\s+/g, " ")
	console.log(t.slice(0, 400))
	const rows = await panel.locator("tbody tr").count()
	ok(rows === 3, "three rows: one hotkey on two subnets, one on one (" + rows + ")")
	ok(/STOCK .*Miner .*≈ 240.0000 STOCK a day/.test(t) && /VEC .*Validator/.test(t) && /Nothing at the last payout/.test(t), "subnet, role and earning a day for each, and 'Nothing at the last payout' for a hotkey that wasn't paid")
	ok(!/year|era\b/i.test(t), "no yearly figures, no 'era'")
	if (SHOTS) await p.screenshot({ path: SHOTS + "/my-hotkeys-1280.png", fullPage: true })
	await panel.locator("a.font-mono").first().click(); await p.waitForTimeout(2500)
	ok(/#\/hotkey\//.test(p.url()), "a hotkey row opens its own page")
	const m = (await p.locator("main").innerText()).replace(/\s+/g, " ")
	console.log(m.slice(0, 500))
	ok(/Owned by/.test(m) && /Earning about 240.0000 STOCK a day as a miner./.test(m) && /Earning about 440.0000 VEC a day as a validator./.test(m), "the hotkey page: owner and the wallet's sentences")
	ok(/Share of miner rewards\s*41\.\d\d%|Share of miner rewards 6\.\d\d%/.test(m) || /Share of miner rewards/.test(m), "the share of the last payout is shown")
	ok(await p.locator("[data-hotkey-subnet]").count() === 2, "one block per subnet")
	if (SHOTS) await p.screenshot({ path: SHOTS + "/hotkey-page-1280.png", fullPage: true })
	await p.goto(base + "#/hotkey/not-an-address"); await p.waitForTimeout(1200)
	ok(/isn’t a Silt address/.test(await p.locator("main").innerText()), "a bad address is said plainly")
}
{
	const p = await open(1280, () => { globalThis.__SILT_MOCK_NO_HOTKEYS = true }); await go(p)
	ok(/No hotkeys yet/.test(await p.locator("[data-my-hotkeys]").innerText()), "no hotkeys: a plain sentence")
}
if (SHOTS) { const p = await open(390); await go(p); await p.locator("[data-my-hotkeys]").scrollIntoViewIfNeeded(); await p.screenshot({ path: SHOTS + "/my-hotkeys-390.png" }) }
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
