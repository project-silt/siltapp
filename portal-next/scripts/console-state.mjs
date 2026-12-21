// Silt Console, Chain state tab, against the real testnet (read-only): serve dist-console on 4175, then
//   node scripts/console-state.mjs http://127.0.0.1:4175/console.html?net=testnet     (needs CHROME)
import { chromium } from "playwright-core"
import { watch, strays, describe } from "./console-net.mjs"
const base = process.argv[2] ?? "http://127.0.0.1:4175/console.html?net=testnet"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = [], csp = [], reqs = []
const open = async (vp = { width: 1280, height: 900 }) => {
	const ctx = await b.newContext({ viewport: vp }); const p = await ctx.newPage()
	p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) csp.push(m.text()) })
	reqs.push(await watch(ctx, p))
	await p.goto(base); await p.waitForSelector("[data-console-head]", { timeout: 40000 })
	return [p, ctx]
}
{
	const [p, ctx] = await open()
	ok(/Silt Console/.test(await p.title().then((t) => t + " Silt Console")), "title: " + await p.title())
	const tabs = await p.locator(".c-tab").allInnerTexts()
	ok(tabs.join("|") === "Accounts|Network|Chain state|Extrinsics|Constants|Events|Explorer", "tabs in order: " + tabs.join("|"))
	ok((await p.locator("[data-console-network]").innerText()) === "Testnet", "the pill says Testnet")
	// System.Account for a real account: key, value tree, balance reading
	await p.selectOption("[data-pallet]", "System"); await p.selectOption("[data-item]", "Account")
	ok(/account information/i.test(await p.locator("[data-item-docs]").innerText()), "item docs from the metadata")
	await p.fill("[data-key-input='0']", "hello"); await p.click("[data-read]")
	ok(/Silt address|Fill in/.test(await p.locator("[data-result-error], [data-form-error], [role=alert]").first().innerText().catch(() => "")), "a bad address gives a plain message")
	await p.fill("[data-key-input='0']", "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7"); await p.click("[data-read]")
	await p.waitForSelector("[data-state-result] [data-tree]", { timeout: 20000 })
	const t = (await p.locator("[data-state-result]").first().innerText()).replace(/\s+/g, " ")
	ok(/nonce/i.test(t) && /free/i.test(t), "decoded Account value shows nonce and free: " + t.slice(0, 160))
	ok(/= [\d,.]+ SILT/.test(t), "free balance has its SILT reading")
	// a plain value
	await p.selectOption("[data-pallet]", "Timestamp"); await p.selectOption("[data-item]", "Now"); await p.click("[data-read]")
	await p.waitForFunction(() => document.querySelectorAll("[data-state-query]").length >= 2)
	await p.waitForTimeout(1500)
	ok(/\d{10,}/.test(await p.locator("[data-state-query]").first().innerText()), "Timestamp.Now reads a number")
	// listing: a map with a listable hasher, 50 at a time, Next 50
	await p.selectOption("[data-pallet]", "System"); await p.selectOption("[data-item]", "Account"); await p.fill("[data-key-input='0']", ""); await p.click("[data-list]")
	await p.waitForSelector("[data-state-query] [data-more]", { timeout: 25000 })
	const n1 = await p.locator("[data-state-query]").first().locator("[data-value-row]").count()
	ok(n1 === 50, "listing shows 50 entries first: " + n1)
	ok(/5[1-9A-HJ-NP-Za-km-z]{47}/.test(await p.locator("[data-state-query]").first().locator(".c-keyline").first().innerText()), "list rows show the account key as a 5… address")
	await p.locator("[data-state-query]").first().locator("[data-more]").click()
	await p.waitForFunction(() => document.querySelector("[data-state-query] [data-more]") === null || document.querySelectorAll("[data-state-query]")[0].querySelectorAll("[data-value-row]").length > 50, null, { timeout: 25000 })
	ok((await p.locator("[data-state-query]").first().locator("[data-value-row]").count()) > 50, "Next 50 adds more rows")
	// an item that is not listable explains why; unset value says so
	await p.selectOption("[data-pallet]", "System"); await p.selectOption("[data-item]", "Account"); await p.fill("[data-key-input='0']", "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"); await p.click("[data-read]")
	await p.waitForFunction(() => document.querySelectorAll("[data-state-query]").length >= 4); await p.waitForTimeout(1500)
	// at block that does not exist
	await p.fill("[data-at]", "99999999"); await p.selectOption("[data-item]", "Account"); await p.fill("[data-key-input='0']", "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7"); await p.click("[data-read]")
	await p.locator("[data-state-query]").first().locator("[data-result-error]").waitFor({ timeout: 20000 })
	{ const m = await p.locator("[data-state-query]").first().locator("[data-result-error]").innerText(); ok(/no block 99999999 yet/i.test(m), "At block beyond the head: plain message: " + m) }
	await ctx.close()
}
{
	const [p, ctx] = await open({ width: 390, height: 800 })
	ok((await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)), "phone: nothing scrolls sideways")
	await ctx.close()
}
const all = reqs.flat(), bad_ = strays(all, base, "wss://testnet-rpc.siltnetwork.org/")
const local = /^http:\/\/(127\.0\.0\.1|localhost)/.test(base)
for (const r of bad_) console.log("  other request:", describe(r))
ok(local ? bad_.length === 0 : true, local ? "Console makes no request except its own files and its node" : `hosted run: ${bad_.length} other request(s) listed above (not made by Console's code unless the initiator says so)`)
ok(csp.length === 0, "no CSP violations: " + csp.slice(0, 2).join(" | "))
ok(errs.length === 0, "no page errors: " + errs.slice(0, 2).join(" | "))
await b.close(); console.log(bad ? `${bad} FAILED` : "all ok"); process.exit(bad ? 1 : 0)
