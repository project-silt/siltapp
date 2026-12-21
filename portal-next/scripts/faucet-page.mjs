// The Faucet page (testnet only) on the mock chain, with the faucet's answers faked: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/faucet-page.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const SHOTS = process.argv[3]
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (testnet, w = 1280, mode = "light") => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: mode })
	await ctx.addInitScript(([t, m]) => { if (t) globalThis.__SILT_MOCK_TESTNET = true; localStorage.setItem("silt-theme", m) }, [testnet, mode])
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p
}
const connect = async (p) => {
	await p.getByRole("button", { name: /Connect/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).filter({ hasNotText: /Get test/ }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
}
const text = async (p) => (await p.locator("main").innerText()).replace(/\s+/g, " ")
const answer = (p, status, body, seen) => p.route("**/faucet/v1/claim", async (r) => { seen?.push(JSON.parse(r.request().postData() ?? "{}")); await r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }) })

{ // mainnet: no such page, no link
	const p = await open(false)
	await p.goto(base + "#/faucet"); await p.waitForTimeout(2500)
	ok(/Page not found/.test(await text(p)), "mainnet: /faucet is 'Page not found'")
	ok(await p.locator("a", { hasText: "Faucet" }).count() === 0, "mainnet: no Faucet link in the menu")
}
{ // testnet
	const p = await open(true)
	const seen = []
	await answer(p, 200, { ok: true, amount: 10, block: "0x" + "ab".repeat(32), address: "5Fa4c3kExampleAddressForTheMockFaucet1234567890abcd" }, seen)
	await p.goto(base + "#/stake"); await p.waitForTimeout(2000)
	await p.locator('nav[aria-label="Main"] a', { hasText: "Faucet" }).click(); await p.waitForTimeout(1500)
	ok(/#\/faucet$/.test(p.url()) && /Get test SILT/.test(await text(p)), "the Faucet menu item opens the page inside the app (the normal nav stays)")
	ok(await p.locator('nav[aria-label="Main"]').count() === 1, "the normal site nav is there")
	ok((await p.inputValue("#faucet-address")) === "", "not connected: the address field is empty")
	ok(await p.getByRole("button", { name: "Get test SILT" }).isDisabled(), "the button waits for an address")
	await connect(p)
	const filled = await p.inputValue("#faucet-address")
	ok(/^5/.test(filled), "connected: the field is filled with the wallet's account (" + filled.slice(0, 8) + "…)")
	await p.fill("#faucet-address", "5Edited" + filled.slice(7))
	await p.waitForTimeout(300)
	ok((await p.inputValue("#faucet-address")).startsWith("5Edited"), "the field stays editable")
	await p.getByRole("button", { name: "Get test SILT" }).click(); await p.waitForTimeout(800)
	const t = await text(p)
	ok(/Sent 10 test SILT to 5Fa4c…0abcd/.test(t) && (await p.getByRole("link", { name: /View the block/ }).getAttribute("href"))?.startsWith("#/block/0xabab"), "sent: amount, the address and a link to the block")
	ok(seen.length === 1 && seen[0].address.startsWith("5Edited"), "the edited address is what was posted to /faucet/v1/claim")
	if (SHOTS) await p.screenshot({ path: `${SHOTS}/faucet-sent-1280.png` })
	await p.unroute("**/faucet/v1/claim")
	await answer(p, 429, { ok: false, error: "this address already had test SILT today (UTC)" })
	await p.getByRole("button", { name: "Get test SILT" }).click(); await p.waitForTimeout(800)
	const t2 = await text(p)
	ok(/Not sent: this address already had test SILT today \(UTC\)\. You can claim again after [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M \S+\./.test(t2), "refused: the faucet's own reason and when claiming opens, in local time")
	await p.unroute("**/faucet/v1/claim")
	await answer(p, 503, { ok: false, error: "the faucet is nearly empty; ask in the Silt channel" })
	await p.getByRole("button", { name: "Get test SILT" }).click(); await p.waitForTimeout(800)
	ok(/Not sent: the faucet is nearly empty; ask in the Silt channel\.$/.test((await text(p)).trim()) || /nearly empty; ask in the Silt channel\./.test(await text(p)) && !/claim again/.test(await text(p)), "other refusals: the reason only, no time")
	await p.unroute("**/faucet/v1/claim")
	await p.route("**/faucet/v1/claim", (r) => r.fulfill({ status: 502, contentType: "text/html", body: "<html>bad gateway</html>" }))
	await p.getByRole("button", { name: "Get test SILT" }).click(); await p.waitForTimeout(800)
	ok(/Not sent: the faucet answered with an error \(HTTP 502\); try again in a minute/.test(await text(p)), "an HTML error page is put plainly")
	await p.goto(base + "#/stake"); await p.waitForTimeout(500)
}
if (SHOTS) for (const w of [390, 1280, 1440]) for (const mode of ["light", "dark"]) {
	const p = await open(true, w, mode)
	await p.goto(base + "#/faucet"); await p.waitForTimeout(1500); await connect(p); await p.mouse.move(5, 700); await p.waitForTimeout(300)
	await p.screenshot({ path: `${SHOTS}/faucet-${w}-${mode}.png` })
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
