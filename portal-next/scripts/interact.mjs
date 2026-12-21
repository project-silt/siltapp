// Checks that need clicking: theme switch keeps form input and wallet, phone menu, a stake with the test wallet. Mock chain.
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4173/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
// --- desktop: connect, type an amount, switch theme, nothing lost
{
	const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
	p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()))
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	await p.getByRole("button", { name: /Connect/ }).first().click(); await p.waitForTimeout(800)
	const pickBtn = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).first()
	if (await pickBtn.count()) await pickBtn.click().catch(() => {})
	await p.waitForTimeout(1500)
	console.log("connect state:", (await p.locator("header").innerText()).replace(/\n/g, " ").slice(-60))
	const amt = p.locator('input[inputmode="decimal"]').first()
	await amt.fill("12.5")
	await p.evaluate(() => { window.__m = 1; window.scrollTo(0, 120) })
	const hdr = async () => (await p.locator("header").innerText()).replace(/\n/g, " ")
	const before = await hdr()
	await p.getByRole("button", { name: "Light" }).first().click(); await p.waitForTimeout(400)
	ok((await amt.inputValue()) === "12.5", "amount typed survives theme switch")
	ok((await p.evaluate(() => window.__m)) === 1, "no page reload on theme switch")
	ok((await hdr()).replace(/[☀☾◐]/g, "") === before.replace(/[☀☾◐]/g, ""), "wallet connection kept (header unchanged)")
	ok(await p.evaluate(() => document.documentElement.dataset.mode === "light" && getComputedStyle(document.documentElement).colorScheme.includes("light")), "light colours applied (body is transparent over the page art, so the mode and colour scheme are checked)")
	const stakeBtn = p.getByRole("button", { name: /^Stake\b/ }).last()
	if (await stakeBtn.isEnabled().catch(() => false)) {
		await stakeBtn.click(); await p.waitForTimeout(3000)
		const t = await p.locator("main").innerText()
		ok(/staked|Staked|in block|confirmed|Done|success/i.test(t), "stake with the test wallet reported a result")
	} else console.log("note: Stake button not enabled in this state")
	// keyboard: tab to first control, see focus ring
	await p.keyboard.press("Tab"); await p.keyboard.press("Tab")
	const ring = await p.evaluate(() => { const e = document.activeElement; const s = e && getComputedStyle(e); return s ? s.outlineStyle + " " + s.outlineWidth + " " + s.boxShadow.slice(0, 40) : "" })
	ok(!/^none 0px none/.test(ring), "focused control has a visible ring: " + ring)
}
// --- phone: menu opens, highlights current, closes on navigation, closes when the window grows
{
	const p = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage()
	await p.goto(base + "#/subnets"); await p.waitForTimeout(2000)
	await p.getByRole("button", { name: "Menu" }).click(); await p.waitForTimeout(600)
	ok(await p.locator('dialog[open] button[aria-current="page"]').filter({ hasText: "Subnets" }).count() === 1, "menu marks Markets as the current page")
	ok(await p.getByText("Activity", { exact: true }).count() === 0, "Activity is not in the phone menu")
	await p.setViewportSize({ width: 1300, height: 800 }); await p.waitForTimeout(600)
	await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(600)
	ok(await p.getByRole("button", { name: "Menu" }).isVisible() && await p.locator('dialog[open] button[aria-current="page"]').count() === 0, "menu closed after the window grew past the breakpoint")
	await p.getByRole("button", { name: "Menu" }).click(); await p.waitForTimeout(500)
	await p.evaluate(() => { location.hash = "#/stake" }); await p.waitForTimeout(800)
	ok(await p.locator('dialog[open] button[aria-current="page"]').count() === 0, "menu closed when the route changed (not by a menu click)")
	ok((await p.title()) === "Stake · Siltapp", "tab title follows the page: " + (await p.title()))
}
console.log(errs.length ? "console errors: " + errs.slice(0, 3).join(" | ") : "no console errors")
await b.close(); process.exit(bad ? 1 : 0)
