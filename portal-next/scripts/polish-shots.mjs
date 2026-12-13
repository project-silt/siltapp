// Before/after shots for the polish pass: node scripts/polish-shots.mjs <baseUrl> <outDir> [widths] [themes]
import { chromium } from "playwright-core"
import fs from "node:fs"
const [base, out, wArg, tArg] = process.argv.slice(2)
const widths = (wArg ?? "1440,1280,900,390,320").split(",").map(Number)
const themes = (tArg ?? "dark,light").split(",")
fs.mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: process.env.CHROME })
const url = (h) => base + "#" + h
const find = await b.newPage({ viewport: { width: 1440, height: 900 } })
await find.goto(url("/explorer")); await find.waitForSelector('a[href*="#/tx/"]', { timeout: 40000 }).catch(() => {})
const tx = await find.evaluate(() => document.querySelector('a[href*="#/tx/"]')?.getAttribute("href")?.split("#")[1] ?? null)
const acct = await find.evaluate(() => document.querySelector('a[href*="#/account/"]')?.getAttribute("href")?.split("#")[1] ?? null)
const blk = await find.evaluate(() => document.querySelector('a[href*="#/block/"]')?.getAttribute("href")?.split("#")[1] ?? null)
await find.close()
const routes = { explorer: "/explorer", network: "/network", block: blk ?? "/block/100", tx: tx ?? "/explorer", account: acct ?? "/explorer", markets: "/markets", trade: "/trade", stake: "/stake", subnets: "/subnets", subnet: "/subnets/2", subnet1: "/subnets/1", validators: "/validators", portfolio: "/portfolio", advanced: "/trade/2/advanced", activity: "/activity", notfound: "/nope", badaddress: "/account/hello" }
console.log(routes)
const only = process.env.ONLY?.split(",")
for (const theme of themes) for (const w of widths) {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 } })
	await ctx.addInitScript((t) => localStorage.setItem("silt-theme", t), theme)
	if (process.env.LOGO_PNG) await ctx.route("https://indexer.mock/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: fs.readFileSync(process.env.LOGO_PNG) }))
	const p = await ctx.newPage(); const errs = []
	p.on("pageerror", (e) => errs.push(e.message))
	for (const [name, r] of Object.entries(routes)) {
		if (only && !only.includes(name)) continue
		await p.goto(url(r)); await p.waitForTimeout(name === "markets" || name === "subnets" || name === "network" || name === "explorer" ? 7000 : 4500)
		const sw = await p.evaluate(() => document.documentElement.scrollWidth)
		await p.screenshot({ path: `${out}/${name}-${w}-${theme}.png`, fullPage: true })
		if (sw > w + 1) console.log("OVERFLOW", name, w, theme, sw)
	}
	if (errs.length) console.log("ERRORS", w, theme, errs.slice(0, 2))
	await ctx.close()
}
await b.close()
