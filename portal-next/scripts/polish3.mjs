// Checks for the polish-3 batch (ticker, page fades, fixed Swap/Advanced switch, calculator, copy icon, merged Markets). Mock chain.
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w, opts = {}) => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 }, ...opts })
	const p = await ctx.newPage()
	p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()))
	await p.addInitScript(() => { window.__vt = 0; const o = document.startViewTransition?.bind(document); if (o) document.startViewTransition = (cb) => { window.__vt++; return o(cb) } })
	return p
}
// --- desktop
{
	const p = await open(1280)
	await p.goto(base + "#/subnets"); await p.waitForTimeout(2500)
	const t = await p.evaluate(() => { const el = document.querySelector(".ticker"); const tr = document.querySelector(".ticker-track"); const cs = getComputedStyle(el); return { ov: cs.overflowX, name: getComputedStyle(tr).animationName, sw: el.scrollWidth, cw: el.clientWidth } })
	ok(t.ov === "hidden" && t.name === "ticker-scroll", `ticker has no scrollbar and scrolls (${t.ov}, ${t.name})`)
	await p.hover(".ticker"); await p.waitForTimeout(150)
	ok(await p.evaluate(() => getComputedStyle(document.querySelector(".ticker-track")).animationPlayState) === "paused", "ticker pauses on hover")
	await p.mouse.move(5, 5); await p.waitForTimeout(150)
	ok(await p.evaluate(() => getComputedStyle(document.querySelector(".ticker-track")).animationPlayState) === "running", "ticker runs again when the pointer leaves")
	const w0 = await p.evaluate(() => { const tr = document.querySelector(".ticker-track"); return tr.children[0].getBoundingClientRect().width + 0 }), w1 = await p.evaluate(() => document.querySelector(".ticker-track").getBoundingClientRect().width)
	ok(Math.abs(w1 - 2 * w0) < 1, `ticker loop is seamless (track ${w1.toFixed(1)} = 2 × ${w0.toFixed(1)})`)
	await p.hover(".ticker"); await p.waitForTimeout(200); await p.locator(".ticker a").first().click({ force: true }); await p.waitForTimeout(800)
	ok(/#\/subnets\/\d+/.test(p.url()), "clicking a ticker item opens that market: " + p.url().split("#")[1])
	// markets table: sorted by market cap, merged columns
	await p.goto(base + "#/subnets"); await p.waitForTimeout(2500)
	const heads = await p.locator("table thead th").allInnerTexts()
	ok(heads.some((h) => /Owner/.test(h)) && heads.some((h) => /Market cap/.test(h)) && heads.some((h) => /Depth/.test(h)), "Markets table has owner, depth/spread and market cap columns: " + heads.map((h) => h.trim()).filter(Boolean).join(" | "))
	ok((await p.locator("table thead th[aria-sort]").first().innerText()).includes("Market cap"), "sorted by market cap by default")
	ok(await p.getByRole("link", { name: "Register a subnet" }).count() > 0, "Register a subnet is on the Markets page")
	// header stays put across a page change; a View Transition runs
	const hdr = async () => JSON.stringify(await p.locator("header").boundingBox())
	const h0 = await hdr()
	await p.evaluate(() => (window.__vt = 0))
	await p.getByRole("link", { name: "Stake", exact: true }).first().click(); await p.waitForTimeout(700)
	ok(await p.evaluate(() => window.__vt) >= 1, "page change runs a View Transition")
	ok((await hdr()) === h0, "header did not move across the page change")
	// Swap/Advanced switch sits in the same place on both
	const tab = async (name) => JSON.stringify(await p.getByRole("tab", { name, exact: true }).first().boundingBox())
	await p.goto(base + "#/trade/1"); await p.waitForTimeout(2500)
	const s1 = await tab("Advanced")
	await p.getByRole("tab", { name: "Advanced", exact: true }).first().click(); await p.waitForTimeout(1500)
	ok((await tab("Advanced")) === s1, "Swap/Advanced switch is in the same place on both views (1280)")
	// copy icon
	await p.goto(base + "#/validators"); await p.waitForTimeout(2000)
	await p.locator("table tbody tr a").first().click(); await p.waitForTimeout(2000)
	const copy = p.getByRole("button", { name: /Copy/ }).first()
	ok((await copy.count()) > 0 && (await copy.locator("svg").count()) === 1 && !/^\s*Copy\s*$/.test(await copy.innerText()), "copy button is an icon, not the word")
	const stakeLink = p.getByRole("link", { name: "Stake with this validator" })
	ok((await stakeLink.count()) === 1, "validator page has 'Stake with this validator'")
	const stash = await p.evaluate(() => decodeURIComponent(location.hash.split("/validator/")[1]))
	await stakeLink.click(); await p.waitForTimeout(2500)
	ok(/#\/stake\?validator=/.test(p.url()), "opens Stake with the validator in the link")
	ok(/from a link|chosen by you/.test(await p.locator("main").innerText()), "that validator is already chosen on the Stake page (shown as from a link)")
	// calculator
	await p.locator('input[aria-label="Amount of SILT"]').fill("100"); await p.waitForTimeout(500)
	const txt = await p.locator("main").innerText()
	ok(/≈ [\d.,]+ SILT a day now/.test(txt) && (/% a day, after validator commission/.test(txt) || /falls sharply as more people stake/.test(txt)), "calculator shows ≈ X SILT a day now and no daily % while the rate is not meaningful")
	ok(/Add rewards to my stake \(compounds\)/.test(txt) && /Pay to my free balance/.test(txt), "reward destination is in the stake form")
	ok(/Next payout/.test(txt) && !/Daily reward round\s*\n?\s*\d/.test(txt), "'Next payout' card replaces the round-number card")
	// footer credits
	const href = await p.getByRole("link", { name: "Credits" }).getAttribute("href")
	const r = await p.request.get(new URL(href, p.url()).href)
	ok(r.ok() && /GNU General Public License/.test(await r.text()), "Credits link opens a real page: " + href)
	// theme change fades through a View Transition
	await p.evaluate(() => (window.__vt = 0))
	await p.getByRole("button", { name: "Light" }).first().click(); await p.waitForTimeout(700)
	ok(await p.evaluate(() => window.__vt) === 1 && await p.evaluate(() => document.documentElement.dataset.mode === "light"), "theme switch fades through a View Transition")
	await p.context().close()
}
// --- reduced motion: no fades, ticker still
{
	const p = await open(1280, { reducedMotion: "reduce" })
	await p.goto(base + "#/subnets"); await p.waitForTimeout(2500)
	ok(await p.evaluate(() => getComputedStyle(document.querySelector(".ticker-track")).animationName) === "none", "reduced motion: ticker is still")
	await p.evaluate(() => (window.__vt = 0))
	await p.getByRole("link", { name: "Stake", exact: true }).first().click(); await p.waitForTimeout(600)
	await p.getByRole("button", { name: "Light" }).first().click(); await p.waitForTimeout(400)
	ok(await p.evaluate(() => window.__vt) === 0, "reduced motion: no page or theme transitions")
	await p.context().close()
}
// --- phone
{
	const p = await open(390)
	await p.goto(base + "#/trade/1"); await p.waitForTimeout(2500)
	const tab = async () => JSON.stringify(await p.getByRole("tab", { name: "Advanced", exact: true }).first().boundingBox())
	const a = await tab()
	await p.getByRole("tab", { name: "Advanced", exact: true }).first().click(); await p.waitForTimeout(1500)
	ok((await tab()) === a, "Swap/Advanced switch is in the same place on both views (390)")
	await p.goto(base + "#/trade/1"); await p.waitForTimeout(2500)
	const gear = p.getByRole("button", { name: "Max price setting" })
	ok((await gear.innerText()).includes("Max price +5%") && (await gear.boundingBox()).height >= 38, "swap settings is a real button labelled 'Max price +5%': " + (await gear.innerText()).trim())
	await p.context().close()
}
console.log(errs.length ? "console errors: " + [...new Set(errs)].slice(0, 4).join(" | ") : "no console errors")
if (errs.length) bad++
await b.close()
process.exit(bad ? 1 : 0)
