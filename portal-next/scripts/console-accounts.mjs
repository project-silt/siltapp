// Silt Console, Accounts tab, with a stand-in wallet injected by the test (never in the build). Real testnet reads.
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4175/console.html?net=testnet"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const run = async (opts, fn) => {
	const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); const errs = []
	p.on("pageerror", (e) => errs.push(e.message))
	if (opts) { await p.addInitScript(`window.__MOCK_WALLET__ = ${JSON.stringify(opts)}`); await p.addInitScript({ path: new URL("../test-support/mock-wallet.js", import.meta.url).pathname }) }
	await p.goto(base.replace("console.html", "console.html") + "#/accounts"); await p.waitForSelector("[data-console-head]", { timeout: 40000 })
	await fn(p); ok(errs.length === 0, "no page errors " + errs.join("; ")); await ctx.close()
}
await run(null, async (p) => { await p.waitForSelector("[data-wallet-state=missing]", { timeout: 8000 }); ok(true, "no wallet: plain 'not installed' message"); ok(/in-browser accounts are off/.test(await p.locator("[data-accounts]").innerText()), "the page says in-browser accounts are off"); ok(await p.locator("[data-connect]").count() === 0, "no connect button without a wallet") })
await run({}, async (p) => {
	await p.click("[data-connect]"); await p.waitForSelector("[data-account-row]")
	ok(/^5/.test(await p.locator("[data-account-row] .t-val").innerText()), "shows a 5… Silt address")
	await p.waitForFunction(() => !/…$/.test(document.querySelector("[data-balance]").textContent), null, { timeout: 30000 })
	ok(await p.locator("[data-account-row]").count() === 1, "one account row")
	console.log("  balance reads:", await p.locator("[data-balance]").innerText())
	ok(await p.locator("[data-network-mismatch]").count() === 0, "network matches: no warning")
	ok((await p.evaluate(() => __mockCalls.map((c) => c[0] + ":" + (c[1] ?? "")))).join() === "enable:Silt Console", "only enable() was called (no submit)")
	await p.click("[data-disconnect]"); ok(await p.locator("[data-connect]").count() === 1, "disconnect returns to Connect")
})
await run({ old: true }, async (p) => { await p.click("[data-connect]"); await p.waitForSelector("[data-wallet-state=outdated]"); ok(/update Silt Wallet/.test(await p.locator("[data-wallet-state]").innerText()), "a wallet without capabilities(): 'please update', nothing offered") ; ok(await p.locator("[data-account-row]").count() === 0, "no accounts listed from an old wallet") })
await run({ reject: true }, async (p) => { await p.click("[data-connect]"); await p.waitForSelector("[data-wallet-state=refused]"); ok(/declined/.test(await p.locator("[data-wallet-state]").innerText()), "declined message") })
await run({ genesis: "0x" + "11".repeat(32) }, async (p) => { await p.click("[data-connect]"); await p.waitForSelector("[data-network-mismatch]"); ok(true, "a wallet on another network shows the mismatch warning") })
await b.close(); console.log(bad ? bad + " FAILED" : "all ok"); process.exit(bad ? 1 : 0)
