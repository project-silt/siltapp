// Checks for the W7 audit fixes (SA-2 … SA-8). Mock chain: run against `pnpm build:test` served on 4174.
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w = 1280) => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 } })
	const p = await ctx.newPage()
	p.on("pageerror", (e) => errs.push(e.message))
	return p
}
const connect = async (p) => {
	await p.getByRole("button", { name: /Connect/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).first()
	if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
}
const tag = process.argv[3] ?? ""
const want = (id) => !tag || tag === id

if (want("sa2")) {
	const p = await open()
	await p.goto(base + "#/subnets/register"); await p.waitForTimeout(2500)
	const t = await p.locator("main").innerText()
	ok(/The account you connect becomes the subnet’s owner/.test(t), "SA-2 Register says the connected account becomes the owner")
	ok(/hotkey/i.test(t) && !/Owner’s Silt address/.test(t) && !/Who owns the subnet/.test(t), "SA-2 the field is called the subnet’s hotkey, not “Owner’s Silt address”")
}
await b.close()
if (errs.length) console.log("page errors:", [...new Set(errs)].slice(0, 4))
console.log(bad ? `FAIL: ${bad}` : "all ok")
process.exit(bad ? 1 : 0)
