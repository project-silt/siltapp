// The network pill's menu: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/network-switch.mjs http://127.0.0.1:4174/      (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const run = async (site, hash, vp, fn) => {
	const ctx = await b.newContext({ viewport: vp })
	await ctx.addInitScript((s) => { globalThis.__SILT_MOCK_SITE = s }, site)
	const nav = []
	await ctx.route(/^https:\/\/(testnet\.)?siltapp\.io\//, (r) => { r.fulfill({ contentType: "text/html", body: "<p>navigated</p>" }) })
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message))
	await p.goto(base + hash); await p.waitForTimeout(1800)
	const urls = () => [p.url()]
	await fn(p, nav, urls); await ctx.close()
}
for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 800 }]) {
	const tag = vp.width + "px: "
	await run("testnet", "#/accounts", vp, async (p, _n, urls) => {
		const pill = p.locator("[data-header-item=pill]")
		await pill.click(); await p.waitForTimeout(300)
		ok(await p.locator("[data-network-menu]").isVisible(), tag + "click opens the menu")
		const items = (await p.locator("[data-network-option]").allInnerTexts()).map((t) => t.replace(/\s+/g, " "))
		ok(items.length === 2 && /^\s*Mainnet siltapp\.io/.test(items[0].replace(/^✓?\s*/, "")) && /Testnet testnet\.siltapp\.io/.test(items[1]), tag + "Mainnet and Testnet with their hosts: " + items.join(" | "))
		ok(/✓/.test(items[1]) && !/✓/.test(items[0]), tag + "the tick is on the current network (Testnet)")
		const box = await p.locator("[data-network-menu]").boundingBox()
		ok(box && box.x >= 0 && box.x + box.width <= vp.width, tag + "the menu fits the screen")
		await p.keyboard.press("Escape"); await p.waitForTimeout(200)
		ok(!(await p.locator("[data-network-menu]").count()), tag + "Escape closes it")
		await pill.click(); await p.waitForTimeout(200); await p.mouse.click(5, vp.height - 5); await p.waitForTimeout(200)
		ok(!(await p.locator("[data-network-menu]").count()), tag + "a click outside closes it")
		await pill.click(); await p.waitForTimeout(200)
		await p.locator("[data-network-option=mainnet]").click(); await p.waitForTimeout(500)
		ok(urls()[0] === "https://siltapp.io/#/accounts", tag + "Mainnet goes to the same page on siltapp.io: " + urls().join(","))
	})
	await run("testnet", "#/faucet", vp, async (p, _n, urls) => {
		await p.locator("[data-header-item=pill]").click(); await p.waitForTimeout(300)
		await p.locator("[data-network-option=mainnet]").click(); await p.waitForTimeout(500)
		ok(urls()[0] === "https://siltapp.io/", tag + "the faucet page goes to the mainnet home page: " + urls().join(","))
	})
	await run("mainnet", "#/accounts", vp, async (p, _n, urls) => {
		await p.locator("[data-header-item=pill]").click(); await p.waitForTimeout(300)
		const items = (await p.locator("[data-network-option]").allInnerTexts()).map((t) => t.replace(/\s+/g, " "))
		ok(/✓/.test(items[0]) && !/✓/.test(items[1]), tag + "on mainnet the tick is on Mainnet")
		await p.locator("[data-network-option=testnet]").click(); await p.waitForTimeout(500)
		ok(urls()[0] === "https://testnet.siltapp.io/portal-next/#/accounts", tag + "Testnet goes to the same page on the testnet site: " + urls().join(","))
		await p.waitForTimeout(100)
	})
	await run("mainnet", "#/accounts", vp, async (p, _n, urls) => {
		await p.locator("[data-header-item=pill]").click(); await p.waitForTimeout(300)
		await p.locator("[data-network-option=mainnet]").click(); await p.waitForTimeout(500)
		ok(urls()[0].startsWith("http://127.0.0.1"), tag + "choosing the current network goes nowhere")
	})
}
await run(null, "#/accounts", { width: 1280, height: 800 }, async (p) => {
	await p.locator("[data-header-item=pill]").click({ force: true }).catch(() => {}); await p.waitForTimeout(300)
	ok(!(await p.locator("[data-network-menu]").count()), "on a local host with no site, there is no menu")
})
console.log("page errors:", errs.length, errs.slice(0, 3))
await b.close(); process.exit(bad || errs.length ? 1 : 0)
