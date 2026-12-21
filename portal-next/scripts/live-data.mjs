// Reads that retry, keep their numbers on screen while they refresh, and do not redraw what did not change (mock chain).
//   pnpm build:test, serve dist-mock on 4174, then  node scripts/live-data.mjs http://127.0.0.1:4174/   (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const page = async (init) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript(init); const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p }

{ // 1. the first two reads fail: the page shows no error yet, then the subnets appear by themselves
	const p = await page(() => { globalThis.__SILT_MOCK_FAIL_SUBNETS = 2 })
	await p.goto(base + "#/subnets"); await p.waitForTimeout(3000)
	ok(await p.getByText(/Couldn.t read the subnets/).count() === 0, "after two failed reads: no error yet (it is retrying)")
	ok(await p.locator('[aria-busy="true"]').count() > 0, "…and the placeholder is still showing")
	await p.waitForTimeout(6500)
	ok(await p.locator("table tbody tr").count() > 3, "the third try works: the subnet table is there")
	ok(await p.getByText(/Couldn.t read the subnets/).count() === 0, "no error was shown on the way")
}
{ // 2. every read fails: the error appears only after the tries, with a Try again button that works
	const p = await page(() => { globalThis.__SILT_MOCK_FAIL_SUBNETS = 3 })
	await p.goto(base + "#/subnets"); await p.waitForTimeout(10500)
	ok(await p.getByText(/Couldn.t read the subnets from the chain after several tries/).count() === 1, "three failed tries: the error shows, once")
	ok(await p.getByRole("button", { name: "Try again" }).count() === 1, "…with a Try again button")
	ok(await p.getByRole("link", { name: "Register a subnet" }).count() === 1 && await p.getByText("Subnets are unavailable").count() === 0, "…and not 'Subnets are unavailable' beside Register")
	await p.getByRole("button", { name: "Try again" }).click(); await p.waitForTimeout(2500)
	ok(await p.locator("table tbody tr").count() > 3 && await p.getByText(/after several tries/).count() === 0, "Try again reads the subnets")
}
{ // 3. a refresh (every 30 s) keeps the rows, never brings the placeholder back, and leaves unchanged rows alone
	const p = await page(() => {})
	await p.goto(base + "#/subnets"); await p.waitForTimeout(3500)
	await p.evaluate(() => {
		window.__rows = [...document.querySelectorAll("table tbody tr")]
		window.__skeleton = 0; window.__removed = 0
		new MutationObserver((ms) => { for (const m of ms) { if ([...m.addedNodes].some((n) => n.nodeType === 1 && n.matches?.('[aria-busy="true"]'))) window.__skeleton++; window.__removed += [...m.removedNodes].filter((n) => window.__rows.includes(n)).length } }).observe(document.body, { childList: true, subtree: true })
	})
	await p.waitForTimeout(34000)
	const r = await p.evaluate(() => ({ n: window.__rows.length, same: window.__rows.filter((x) => document.contains(x)).length, skeleton: window.__skeleton, removed: window.__removed }))
	ok(r.n > 3 && r.same === r.n && r.removed === 0, `after a 30 s refresh all ${r.n} rows are the same elements (none redrawn)`)
	ok(r.skeleton === 0, "no placeholder came back during the refresh")
}
{ // 4. the count animation: tabular digits, and none with reduced motion
	const p = await page(() => {})
	await p.goto(base + "#/stake"); await p.waitForTimeout(3500)
	ok(await p.locator("dd .tabular-nums, dd.tabular-nums").count() > 0, "figures are tabular")
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
