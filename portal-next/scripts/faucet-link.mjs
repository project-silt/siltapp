// The testnet-only Faucet link (menu, Stake, Register) on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/faucet-link.mjs http://127.0.0.1:4174/        (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (testnet, free) => {
	const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
	await ctx.addInitScript(([t, f]) => { if (t) globalThis.__SILT_MOCK_TESTNET = true; if (f !== null) globalThis.__SILT_MOCK_FREE = f; globalThis.__SILT_MOCK_REG_OPEN = true }, [testnet, free])
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message))
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	await p.getByRole("button", { name: /Connect/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
	return p
}
const link = (p) => p.getByRole("link", { name: /Get free test SILT/ })
const menu = (p) => p.locator('nav[aria-label="Main"] a', { hasText: "Faucet" })
const visit = async (p, h) => { await p.goto(base + "#" + h); await p.waitForTimeout(3500) }
{ // mainnet-like: never shown, even with no SILT at all
	const p = await open(false, 0)
	await visit(p, "/stake"); ok(await menu(p).count() === 0 && await link(p).count() === 0, "mainnet: no Faucet in the menu, none on Stake with 0 SILT")
	await visit(p, "/subnets/register"); ok(await link(p).count() === 0, "mainnet: none on Register with 0 SILT")
}
{ // testnet, no SILT
	const p = await open(true, 0)
	await visit(p, "/stake")
	ok(await menu(p).count() === 1 && (await menu(p).getAttribute("href")) === "https://testnet.siltapp.io/faucet/", "testnet: Faucet in the menu, pointing at testnet.siltapp.io/faucet")
	ok(await link(p).count() === 1, "testnet, 0 SILT: Stake shows 'Get free test SILT'")
	await visit(p, "/subnets/register"); ok(await link(p).count() === 1 && (await link(p).getAttribute("href")) === "https://testnet.siltapp.io/faucet/", "testnet, 0 SILT: Register shows 'Get free test SILT'")
}
{ // testnet, plenty of SILT: the menu item stays, the help links go
	const p = await open(true, null)
	await visit(p, "/stake"); ok(await menu(p).count() === 1 && await link(p).count() === 0, "testnet, enough SILT: menu yes, Stake link no")
	await visit(p, "/subnets/register"); ok(await link(p).count() === 0, "testnet, enough SILT: Register link no")
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
