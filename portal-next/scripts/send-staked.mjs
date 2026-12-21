// Portfolio "Send staked" hand-off on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/send-staked.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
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
const go = async (p) => { await p.goto(base + "#/portfolio"); await p.waitForTimeout(1500); await connect(p); await p.goto(base + "#/portfolio"); await p.waitForTimeout(4000) }
const D = "[data-send-staked]"
const RX = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
{
	const p = await open(1280); await go(p)
	ok(await p.getByRole("button", { name: "Send staked" }).count() === 1, "STOCK (staked) has a 'Send staked' link; SILT and VEC (nothing staked) do not")
	await p.getByRole("button", { name: "Send staked" }).click(); await p.waitForTimeout(600)
	ok(await p.locator(D).isVisible(), "the Send staked box opens")
	const t = await p.locator(D).innerText()
	ok(/Send staked STOCK/.test(t) && /Send from/.test(t) && /^Staked behind .* · 5,210\.4000 STOCK$/.test((await p.locator(D + " select option").first().innerText()).trim()), "title and 'Send from: Staked behind <validator> · amount'")
	ok(/They stay staked with this validator\. The receiver owns them and can unstake them\./.test(t), "the wallet's note under a staked choice")
	const off = async () => (await p.locator("[data-send-off-reason]").count()) ? (await p.locator("[data-send-off-reason]").innerText()).trim() : null
	ok(await off() === "Enter the receiver’s Silt address", "first reason: Enter the receiver’s Silt address")
	await p.getByLabel("To", { exact: true }).fill("not an address"); await p.waitForTimeout(300)
	ok(!(await p.getByRole("button", { name: "Show the steps in Silt Wallet" }).isEnabled()), "a bad address keeps the button off")
	await p.getByLabel("To", { exact: true }).fill(RX); await p.waitForTimeout(500)
	ok(await off() === "Enter an amount", "then: Enter an amount")
	await p.getByLabel("Amount", { exact: true }).fill("999999"); await p.waitForTimeout(300)
	ok(/don’t have that much/.test(await off() ?? ""), "more than is staked: You don’t have that much staked behind this validator")
	await p.getByRole("button", { name: "Max" }).click(); await p.waitForTimeout(300)
	ok(await p.getByRole("button", { name: "Show the steps in Silt Wallet" }).isEnabled(), "Max fills the whole stake and the button turns on")
	await p.getByLabel("Amount", { exact: true }).fill("12.5"); await p.waitForTimeout(200)
	if (SHOTS) await p.screenshot({ path: SHOTS + "/send-staked-form-1280.png" })
	await p.getByRole("button", { name: "Show the steps in Silt Wallet" }).click(); await p.waitForTimeout(500)
	const s = await p.locator("[data-send-steps]").innerText()
	ok(/Silt Wallet 4\.4\.3 or later/.test(s) && /Portfolio, then STOCK, then Send/.test(s) && /Staked behind/.test(s) && /12\.5 STOCK/.test(s) && /5Grwva/.test(s.replace(/\s/g, "")), "the steps: wallet 4.4.3 or later, path, validator, receiver, amount")
	ok(/Nothing is sent from this page/.test(s), "says nothing is sent from this page")
	ok(!/year|era\b/i.test(s), "no yearly figures, no 'era'")
	if (SHOTS) await p.screenshot({ path: SHOTS + "/send-staked-steps-1280.png" })
	await p.getByRole("button", { name: "Done" }).click(); await p.waitForTimeout(300)
	ok(!(await p.locator(D).count()), "Done closes it")
}
{
	const p = await open(1280, () => { globalThis.__SILT_MOCK_NO_TRANSFER = [1] }); await go(p)
	await p.getByRole("button", { name: "Send staked" }).click(); await p.waitForTimeout(800)
	ok(/This subnet’s owner has turned off sending staked STOCK\./.test(await p.locator(D).innerText()), "transfers off: the wallet's sentence, before leaving the page")
	ok(!(await p.getByLabel("To", { exact: true }).count()), "and no form")
	if (SHOTS) await p.screenshot({ path: SHOTS + "/send-staked-off-1280.png" })
}
{ // an address Silt has never seen: stop screen -> tick -> Continue -> the steps (W3's testnet check: Continue used to close the whole box)
	const p = await open(1280, () => { globalThis.__SILT_MOCK_UNSEEN = true }); await go(p)
	await p.getByRole("button", { name: "Send staked" }).click(); await p.waitForTimeout(500)
	await p.getByLabel("To", { exact: true }).fill(RX); await p.getByLabel("Amount", { exact: true }).fill("0.5"); await p.waitForTimeout(400)
	await p.getByRole("button", { name: "Show the steps in Silt Wallet" }).click(); await p.waitForTimeout(500)
	const stop = p.locator("#addr-stop-title")
	ok(await stop.isVisible() && /hasn't seen this address before/.test(await stop.innerText()), "an unseen address: the stop screen opens")
	ok(await p.evaluate(() => document.activeElement?.textContent?.trim() === "Go back"), "focus is on Go back (Enter goes back)")
	ok(!(await p.getByRole("button", { name: "Continue" }).isEnabled()), "Continue is off until the tick")
	await p.getByText("I've checked this address comes from a Silt wallet.", { exact: true }).click(); await p.waitForTimeout(200)
	ok(await p.getByRole("checkbox").getAttribute("aria-checked") === "true", "clicking the words ticks the box")
	if (SHOTS) await p.screenshot({ path: SHOTS + "/send-staked-stop-1280.png" })
	await p.getByRole("button", { name: "Continue" }).click(); await p.waitForTimeout(600)
	ok(await p.locator(D).isVisible(), "Continue does not close the Send staked box")
	ok(await p.locator("[data-send-steps]").isVisible(), "the steps are shown")
	if (SHOTS) await p.screenshot({ path: SHOTS + "/send-staked-after-continue-1280.png" })
	await p.getByRole("button", { name: "Back" }).click(); await p.waitForTimeout(300)
	await p.getByRole("button", { name: "Show the steps in Silt Wallet" }).click(); await p.waitForTimeout(400)
	await p.keyboard.press("Enter"); await p.waitForTimeout(400)
	ok(!(await p.locator("#addr-stop-title").isVisible()) && await p.locator(D).isVisible() && !(await p.locator("[data-send-steps]").count()), "Enter on the stop screen goes back to the form (the box stays open, no steps)")
	await p.getByRole("button", { name: "Show the steps in Silt Wallet" }).click(); await p.waitForTimeout(400)
	await p.keyboard.press("Escape"); await p.waitForTimeout(400)
	ok(await p.locator(D).isVisible() && !(await p.locator("#addr-stop-title").isVisible()), "Escape on the stop screen closes only the stop screen")
}
{ // amounts are cut off, never rounded up
	const p = await open(1280, () => { globalThis.__SILT_MOCK_BONDED = 100 }); await go(p)
	await p.getByRole("button", { name: "Send staked" }).click(); await p.waitForTimeout(400)
	ok(/5,210\.4000 STOCK/.test(await p.locator(D + " select option").first().innerText()), "an exact amount still reads 5,210.4000")
}
if (SHOTS) { const p = await open(390); await go(p); await p.getByRole("button", { name: "Send staked" }).click(); await p.waitForTimeout(500); await p.screenshot({ path: SHOTS + "/send-staked-form-390.png" }) }
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
