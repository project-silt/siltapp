// The Account page's staking panel (public, no wallet) and "Loading account…" until the network is connected:
// `pnpm build:test`, serve dist-mock on 4174, then  node scripts/account-staking.mjs http://127.0.0.1:4174/   (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const ACCT = "5CiPPseXPECbkjWCa6MnjNokrgYjMqmKndv2rSnekmSK2DjL" // not one of the mock chain's validators
const open = async (init, vp = { width: 1280, height: 900 }) => {
	const ctx = await b.newContext({ viewport: vp })
	if (init) await ctx.addInitScript(init)
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message))
	await p.addInitScript(() => { window.__seen = []; new MutationObserver(() => { const t = document.body?.innerText ?? ""; if (/isn.t available/.test(t)) window.__seen.push(t.slice(0, 80)); if (/Loading account/.test(t)) window.__loading = true }).observe(document, { subtree: true, childList: true, characterData: true }) })
	await p.goto(base + "#/account/" + ACCT)
	return [p, ctx]
}
const panel = async (p) => (await p.locator("[data-account-staking]").innerText().catch(() => "")).replace(/\s+/g, " ")
{
	const [p, ctx] = await open()
	await p.waitForTimeout(2500)
	const t = await panel(p)
	ok(/Staking/.test(t) && /Staked behind/.test(t), "the panel shows on a public account page: " + t.slice(0, 160))
	ok(/Rewards go toⓘ? Added to the stake/.test(t), "Rewards go to: Added to the stake")
	ok(/Statusⓘ? (Earning since round \d+|Starts earning in round \d+ \(about [^)]+\))/.test(t), "Earning since round N / Starts earning in round N (about time)")
	const href = await p.locator("[data-account-staking] a[href*='/validator/']").first().getAttribute("href")
	ok(!!href, "the validator is a link: " + href)
	ok(!(await p.evaluate(() => window.__seen)).length, "never shows 'This network isn’t available' while loading")
	ok(await p.evaluate(() => !!window.__loading), "shows 'Loading account…' first")
	// a validator's own account
	const stash = decodeURIComponent((href ?? "").split("/validator/")[1] ?? "")
	await p.goto(base + "#/account/" + stash); await p.waitForTimeout(2500)
	const v = await panel(p)
	ok(/Chain validator/.test(v), "a validator's account says Chain validator: " + v.slice(0, 120))
	await ctx.close()
}
{
	const [p, ctx] = await open(() => { globalThis.__SILT_MOCK_PAYEE = "Stash" }); await p.waitForTimeout(2500)
	ok(/Rewards go toⓘ? Free balance/.test(await panel(p)), "payee Stash: Free balance"); await ctx.close()
}
{
	const [p, ctx] = await open(() => { globalThis.__SILT_MOCK_PAYEE = { Account: "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty" } }); await p.waitForTimeout(2500)
	const t = await panel(p)
	ok(/Rewards go toⓘ? Another account: 5FHn/.test(t) && !!(await p.locator("[data-account-staking] a[href*='/account/']").count()), "payee another account: its address, linked: " + t.slice(t.indexOf("Rewards"), t.indexOf("Rewards") + 80)); await ctx.close()
}
{
	const [p, ctx] = await open(() => { globalThis.__SILT_MOCK_UNLOCKING = [{ value: 25, era: 1 }, { value: 10, era: 99 }] }); await p.waitForTimeout(2500)
	const t = await panel(p)
	ok(/Unlocking 25\.\d+ SILT: can be withdrawn now/.test(t) || /Unlocking 25 SILT: can be withdrawn now/.test(t), "an unlock that is due: can be withdrawn now: " + t.slice(t.indexOf("Unlocking"), t.indexOf("Unlocking") + 90))
	ok(/10(\.\d+)? SILT: can be withdrawn from round 99 \(about /.test(t), "a later unlock: from round N (about local time)"); await ctx.close()
}
{
	const [p, ctx] = await open(() => { globalThis.__SILT_MOCK_BONDED = 0 }); await p.waitForTimeout(2500)
	ok(!(await p.locator("[data-account-staking]").count()), "no stake, no validators, nothing unlocking: no panel"); await ctx.close()
}
{
	const [p, ctx] = await open(null, { width: 390, height: 800 }); await p.waitForTimeout(2500)
	const w = await p.evaluate(() => document.documentElement.scrollWidth)
	ok(w <= 392, "on a phone nothing scrolls sideways (width " + w + ")"); await ctx.close()
}
console.log("page errors:", errs.length, errs.slice(0, 3))
await b.close(); process.exit(bad || errs.length ? 1 : 0)
