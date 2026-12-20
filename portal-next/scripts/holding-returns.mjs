// Portfolio daily returns per staked holding on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/holding-returns.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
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
const lines = async (p) => (await p.locator("[data-holding-return]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim())
{
	const p = await open(1280, () => { globalThis.__SILT_MOCK_BONDED = 100 })
	await p.goto(base + "#/portfolio"); await p.waitForTimeout(1500); await connect(p)
	await p.goto(base + "#/portfolio"); await p.waitForTimeout(4500)
	const l = await lines(p)
	console.log(l)
	ok(l.length >= 1 && l.every((t) => /^≈ [\d.,]+% a day · ≈ [\d.,]+ \S+ a day$/.test(t.replace(/ⓘ/g, "").replace(/\s+/g, " ").trim())), "each staked holding has '≈ X% a day · ≈ Y TOKEN a day'")
	ok(l.some((t) => /SILT a day/.test(t)), "SILT staked has its line")
	ok(l.some((t) => /STOCK a day/.test(t)), "staked STOCK has its line")
	ok(!/year|yearly|APY|APR|% a year/i.test(await p.locator("main").innerText()), "no yearly figures")
	if (SHOTS) { await p.screenshot({ path: SHOTS + "/portfolio-returns-1280.png" }) }
}
{
	const p = await open(1280, () => { globalThis.__SILT_MOCK_BONDED = 0 })
	await p.goto(base + "#/portfolio"); await p.waitForTimeout(1500); await connect(p)
	await p.goto(base + "#/portfolio"); await p.waitForTimeout(4000)
	ok(!(await lines(p)).some((t) => /SILT a day/.test(t)), "nothing staked: no SILT line")
}
if (SHOTS) { const p = await open(390, () => { globalThis.__SILT_MOCK_BONDED = 100 }); await p.goto(base + "#/portfolio"); await p.waitForTimeout(1500); await connect(p); await p.goto(base + "#/portfolio"); await p.waitForTimeout(4500); await p.screenshot({ path: SHOTS + "/portfolio-returns-390.png", fullPage: true }) }
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
