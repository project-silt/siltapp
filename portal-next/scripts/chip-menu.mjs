// The connected-account chip menu and long addresses in small boxes, on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/chip-menu.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const SHOTS = process.argv[3]
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w, mode = "light") => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: mode, permissions: ["clipboard-read", "clipboard-write"] })
	await ctx.addInitScript((m) => { localStorage.setItem("silt-theme", m) }, mode)
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p
}
const connect = async (p) => {
	await p.getByRole("button", { name: /^Connect$/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).filter({ hasNotText: /Get test/ }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
}
const chip = (p) => p.getByRole("button", { name: "Connected account" })
const addrIn = async (p) => (await p.locator("[data-account-address]").innerText()).replace(/\s+/g, "")

{
	const p = await open(1280)
	await p.goto(base + "#/explorer"); await p.waitForTimeout(2000); await connect(p)
	ok(await chip(p).count() === 1, "connected: the chip shows")
	const short = (await chip(p).innerText()).trim()
	await chip(p).click(); await p.waitForTimeout(300)
	ok(await chip(p).count() === 1 && await p.getByRole("button", { name: "Disconnect" }).count() === 1, "clicking the chip opens a menu; it does not disconnect")
	const full = await addrIn(p)
	ok(/^5[1-9A-HJ-NP-Za-km-z]{40,}$/.test(full) && short.startsWith(full.slice(0, 5)), "the menu shows the full address (" + full.slice(0, 10) + "…, " + full.length + " characters)")
	const box = await p.locator("[data-account-address]").evaluate((e) => { const m = e.closest("[role=group]"); return { sw: m.scrollWidth, cw: m.clientWidth, r: m.getBoundingClientRect().right, vw: innerWidth } })
	ok(box.sw <= box.cw + 1 && box.r <= box.vw, "the address stays inside the menu box")
	const sel = await p.evaluate(() => { const e = document.querySelector("[data-account-address]"); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return s.toString().replace(/\s+/g, "") })
	ok(sel === full, "selecting the address gives the plain address (no stray characters)")
	if (SHOTS) await p.screenshot({ path: `${SHOTS}/chip-menu-1280.png`, clip: { x: 700, y: 0, width: 580, height: 420 } })
	await p.getByRole("button", { name: "Copy address" }).click(); await p.waitForTimeout(300)
	ok(await p.getByRole("button", { name: "Copied" }).count() === 1 && (await p.evaluate(() => navigator.clipboard.readText())) === full, "Copy address copies the full address and says Copied")
	await p.waitForTimeout(2000)
	await p.getByRole("link", { name: "View account" }).click(); await p.waitForTimeout(1500)
	ok(p.url().endsWith("#/account/" + full) && await p.getByRole("button", { name: "Disconnect" }).count() === 0, "View account opens the Account page and closes the menu")
	await chip(p).click(); await p.keyboard.press("Escape")
	ok(await p.getByRole("button", { name: "Disconnect" }).count() === 0, "Escape closes the menu")
	await chip(p).click(); await p.mouse.click(300, 600)
	ok(await p.getByRole("button", { name: "Disconnect" }).count() === 0, "a click outside closes it")
	await chip(p).click(); await p.getByRole("button", { name: "Disconnect" }).click(); await p.waitForTimeout(800)
	ok(await p.getByRole("button", { name: /^Connect$/ }).count() > 0 && await chip(p).count() === 0, "Disconnect (at the bottom) disconnects")
}
{ // tooltips with a full address wrap inside the box
	for (const w of [390, 1280]) {
		const p = await open(w)
		await p.goto(base + "#/accounts"); await p.waitForTimeout(3500)
		const link = p.locator("table tbody tr a[href*='/account/']").first()
		await link.hover(); await p.waitForTimeout(600)
		const tip = p.locator('[role=tooltip]').first()
		const m = await tip.evaluate((e) => { const r = e.getBoundingClientRect(); return { sw: e.scrollWidth, cw: e.clientWidth, l: r.left, r: r.right, vw: innerWidth, t: e.innerText.length } })
		ok(m.t > 40 && m.sw <= m.cw + 1 && m.l >= 0 && m.r <= m.vw, `${w}px: a tooltip holding a full address wraps inside its box (${m.cw}px wide, ${m.t} characters)`)
		if (SHOTS) await p.screenshot({ path: `${SHOTS}/tooltip-address-${w}.png` })
	}
}
{ // every page, phone width: no full address runs out of its box and the page doesn't scroll sideways
	const p = await open(390)
	await p.goto(base + "#/explorer"); await p.waitForTimeout(2000); await connect(p)
	const addr = await (async () => { await chip(p).click(); const a = await addrIn(p); await p.keyboard.press("Escape"); return a })()
	const val = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
	const pages = ["/explorer", "/network", "/accounts", "/account/" + addr, "/validators", "/validator/" + val, "/stake?validator=" + val, "/stake", "/portfolio", "/activity", "/subnets", "/subnets/1", "/subnets/register", "/trade", "/faucet"]
	for (const h of pages) {
		await p.goto(base + "#" + h); await p.waitForTimeout(3000)
		const r = await p.evaluate(() => {
			const out = []
			for (const e of document.querySelectorAll("body *")) {
				if (e.children.length) continue
				const t = e.textContent ?? ""; if (!/[1-9A-HJ-NP-Za-km-z]{40,}/.test(t)) continue
				const r = e.getBoundingClientRect(); if (!r.width) continue
				if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === "visible" || r.right > innerWidth + 1) out.push(e.tagName + ":" + t.slice(0, 18))
			}
			return { out, side: document.documentElement.scrollWidth > innerWidth + 1 }
		})
		ok(!r.out.length && !r.side, `390px ${h.slice(0, 28)}: no long address overflows its box${r.out.length ? " " + r.out.join(",") : ""}${r.side ? " (page scrolls sideways)" : ""}`)
	}
}
if (SHOTS) for (const w of [390, 1280, 1440]) for (const mode of ["light", "dark"]) {
	const p = await open(w, mode); await p.goto(base + "#/explorer"); await p.waitForTimeout(2000); await connect(p)
	await chip(p).click(); await p.waitForTimeout(400); await p.mouse.move(5, 5)
	await p.screenshot({ path: `${SHOTS}/chip-${w}-${mode}.png`, clip: { x: 0, y: 0, width: w, height: 460 } })
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
