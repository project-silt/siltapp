// "Activity from block N" where the indexer's history starts: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/history-from.mjs http://127.0.0.1:4174/      (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const run = async (from, fn) => {
	const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
	if (from) await ctx.addInitScript((f) => { globalThis.__SILT_MOCK_INDEX_FROM = f }, from)
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message))
	await p.goto(base + "#/portfolio"); await p.waitForTimeout(1500)
	await p.getByRole("button", { name: /^Connect$/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).filter({ hasNotText: /Get test/ }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500); await fn(p)
}
await run(5400, async (p) => {
	await p.goto(base + "#/activity"); await p.waitForTimeout(3500)
	const t = (await p.locator("[data-history-from]").first().innerText().catch(() => "")).replace(/\s+/g, " ")
	ok(/^Activity from block 5,400\. Earlier blocks aren’t listed here yet; that is not the same as no activity\.$/.test(t), "Activity page says where history starts: " + t)
	await p.goto(base + "#/portfolio"); await p.waitForTimeout(3500)
	ok(await p.locator("[data-history-from]").count() === 1, "Portfolio History says it too")
})
await run(0, async (p) => {
	await p.goto(base + "#/activity"); await p.waitForTimeout(3500)
	ok(await p.locator("[data-history-from]").count() === 0, "an index from block 1 says nothing")
})
console.log("page errors:", errs.length)
await b.close(); process.exit(bad ? 1 : 0)
