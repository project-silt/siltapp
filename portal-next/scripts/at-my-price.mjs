// Swap "At my price" on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/at-my-price.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const SHOTS = process.argv[3]
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w = 1280, mode = "light") => {
	const ctx = await b.newContext({ viewport: { width: w, height: 1000 }, colorScheme: mode })
	await ctx.addInitScript((m) => { localStorage.setItem("silt-theme", m) }, mode)
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p
}
const connect = async (p) => {
	await p.getByRole("button", { name: /^Connect$/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).filter({ hasNotText: /Get test|At my price/ }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
}
const card = (p) => p.locator("[data-at-my-price]")
const off = async (p) => (await p.locator("[data-order-off-reason]").count()) ? (await p.locator("[data-order-off-reason]").innerText()).trim() : null

{
	const p = await open()
	await p.goto(base + "#/trade/1"); await p.waitForTimeout(3500)
	ok(await p.getByRole("tab", { name: "At my price" }).count() + await p.getByRole("button", { name: "At my price" }).count() > 0, "the Swap card has the two tabs: Now, best price | At my price")
	await p.getByText("At my price", { exact: true }).first().click(); await p.waitForTimeout(600)
	ok(await card(p).count() === 1, "the At my price tab opens")
	ok((await p.locator('label[for="swap-limit-input"]').innerText()).trim() === "Your price per STOCK", "the price box has its own label: 'Your price per STOCK'")
	ok(await p.evaluate(() => document.activeElement?.id === "swap-limit-input"), "the price box is focused when the tab opens")
	ok(/The most you pay for 1 STOCK\./.test(await card(p).innerText()), "buy: 'The most you pay for 1 STOCK.'")
	const chips = await p.locator("[data-limit-price-chips] button").allInnerTexts()
	ok(chips.length === 3 && /^Highest buy offer/.test(chips[0]) && /^Lowest sell offer/.test(chips[1]) && /^Last trade/.test(chips[2]), "three chips: Highest buy offer / Lowest sell offer / Last trade (" + chips.map((c) => c.replace(/\s+/g, " ")).join(" | ") + ")")
	ok(/Connect Silt Wallet/.test(await card(p).innerText()), "not connected: the button says Connect Silt Wallet")
	await connect(p)
	ok(await off(p) === "Enter an amount", "off, with its reason: 'Enter an amount'")
	await p.getByLabel("Amount of STOCK").fill("5"); await p.waitForTimeout(300)
	ok(await off(p) === "Enter your price", "amount typed: 'Enter your price'")
	await p.locator("#swap-limit-input").fill("0"); await p.waitForTimeout(300)
	ok(await off(p) === "Enter a price above 0, such as 0.25", "price 0: 'Enter a price above 0, such as 0.25'")
	await p.locator("[data-limit-price-chips] button").nth(1).click(); await p.waitForTimeout(300)
	const px = await p.inputValue("#swap-limit-input")
	ok(/^\d+\.\d{2,9}$/.test(px) && (await off(p)) === null, "a chip puts its exact price in the box (" + px + ") and the order can be placed")
	ok(await p.getByRole("button", { name: "Place buy order" }).isEnabled(), "the button says 'Place buy order' and is on")
	await p.getByLabel("Amount of STOCK").fill("999999999"); await p.waitForTimeout(300)
	ok(await off(p) === "You don’t have that much", "more than you have: 'You don’t have that much'")
	await p.getByLabel("Amount of STOCK").fill("5"); await p.waitForTimeout(300)
	await p.locator("[data-limit-price-chips] button").nth(2).click(); await p.waitForTimeout(200)
	await p.locator("#swap-limit-input").fill((Number(await p.inputValue("#swap-limit-input")) * 0.5).toFixed(4)); await p.waitForTimeout(300)
	ok(/is \d+% below the last trade\. Check the price\./.test(await card(p).innerText()), "a price far from the last trade gets a warning")
	await p.getByRole("tab", { name: /^Sell/ }).click(); await p.waitForTimeout(300)
	ok(/The least you take for 1 STOCK\./.test(await card(p).innerText()), "sell: 'The least you take for 1 STOCK.'")
	await p.getByRole("tab", { name: /^Buy/ }).click()
	await p.locator("[data-limit-price-chips] button").nth(0).click(); await p.waitForTimeout(300)
	await p.getByLabel("Amount of STOCK").fill("1"); await p.waitForTimeout(300)
	await p.getByRole("button", { name: "Place buy order" }).click()
	for (let i = 0; i < 12 && !(await p.locator(".mock-wallet-body").count()); i++) await p.waitForTimeout(500)
	ok(await p.locator(".mock-wallet-body").count() > 0, "placing asks the wallet (a resting buy at the highest buy offer)")
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(4500)
	ok(!/rejected|failed|error/i.test(await p.locator("main [role=status]").innerText().catch(() => "")), "the order goes through")
	await p.getByText("Now, best price", { exact: true }).first().click(); await p.waitForTimeout(500)
	ok(await card(p).count() === 0 && /You pay/.test(await p.locator("main").innerText()), "the other tab, Now, best price, is unchanged")
}
if (SHOTS) for (const w of [390, 1280, 1440]) for (const mode of ["light", "dark"]) {
	const p = await open(w, mode); await p.goto(base + "#/trade/1"); await p.waitForTimeout(3500)
	await connect(p); await p.getByText("At my price", { exact: true }).first().click(); await p.waitForTimeout(500)
	await p.getByLabel("Amount of STOCK").fill("5"); await p.waitForTimeout(300)
	await p.mouse.move(5, 5)
	await p.screenshot({ path: `${SHOTS}/at-my-price-${w}-${mode}.png`, fullPage: w === 390 })
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
