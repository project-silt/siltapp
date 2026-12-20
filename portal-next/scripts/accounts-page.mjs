// The Accounts page on the mock chain: rows, paging, phones, "indexer down", screenshots.
//   pnpm build:test, serve dist-mock on 4174, then  node scripts/accounts-page.mjs http://127.0.0.1:4174/ [screenshot folder]   (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const SHOTS = process.argv[3]
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w, mode = "light", init) => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: mode })
	await ctx.addInitScript(([m, i]) => { localStorage.setItem("silt-theme", m); if (i) eval(i) }, [mode, init ?? ""])
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p
}
const text = async (p) => (await p.locator("main").innerText()).replace(/\s+/g, " ")

{ // desktop
	const p = await open(1280)
	await p.goto(base + "#/accounts"); await p.waitForTimeout(3500)
	const t = await text(p)
	ok(/Accounts\s+Every account that holds SILT, largest first/.test(t) || /Every account that holds SILT, largest first/.test(t), "the page has its title and line")
	ok(/160/.test(t) && /Holding 1 SILT or more/.test(t) && /SILT issued/.test(t), "the top figures: accounts, holding 1 SILT or more, SILT issued")
	ok(await p.locator("table tbody tr").count() === 50, "50 rows on the first page")
	const totals = await p.locator("table tbody tr td:nth-child(3)").allInnerTexts()
	const nums = totals.map((s) => Number(s.replace(/[^\d.]/g, "")))
	ok(nums.every((n, i) => i === 0 || nums[i - 1] >= n), "largest total first")
	ok((await p.locator("table tbody tr:first-child td:first-child").innerText()).trim() === "1", "rank starts at 1")
	ok(/Updated 4 min ago · as of block #412,600/.test(t), "'Updated 4 min ago · as of block #412,600'")
	const first = await p.locator("table tbody tr:first-child a[href*='/account/']").getAttribute("href")
	ok(/#\/account\/5/.test(first ?? ""), "the address links to its account page (" + first + ")")
	ok(/Validator/.test(t) && /Stewards \(2-of-3\)/.test(t) && /Subnet 4 owner/.test(t), "labels: Validator, Steward, Subnet N owner")
	ok(/Page 1 of 3/.test(t), "Page 1 of 3")
	await p.getByRole("button", { name: /Next/ }).click(); await p.waitForTimeout(2500)
	const t2 = await text(p)
	ok(/Page 2 of 3/.test(t2) && (await p.locator("table tbody tr:first-child td:first-child").innerText()).trim() === "51", "Next goes to page 2, rank 51")
	await p.reload(); await p.waitForTimeout(3500)
	ok(/Page 2 of 3/.test(await text(p)), "the page number is in the address, so a reload keeps it")
	await p.goto(base + "#/accounts?page=3"); await p.waitForTimeout(3500)
	ok(await p.locator("table tbody tr").count() === 20 && await p.getByRole("button", { name: /Next/ }).isDisabled(), "the last page has 20 rows and Next is off")
	await p.goto(base + "#/explorer"); await p.waitForTimeout(2500)
	ok(await p.getByRole("link", { name: "Accounts" }).count() > 0, "the Explorer tabs link to Accounts, next to Network")
}
{ // phone: Rank, Account, Total only
	const p = await open(390)
	await p.goto(base + "#/accounts"); await p.waitForTimeout(3500)
	const vis = await p.locator("table thead th").evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => e.innerText.trim()))
	ok(vis.join("|") === "Rank|Account|Total", "on a phone only Rank, Account and Total show (" + vis.join("|") + ")")
	ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "the phone page does not scroll sideways")
}
{ // the indexer is down
	const p = await open(1280, "light", "globalThis.__SILT_MOCK_ACCOUNTS_DOWN = true")
	await p.goto(base + "#/accounts"); await p.waitForTimeout(3500)
	ok(/The accounts list appears when the indexer is running\./.test(await text(p)), "indexer down: a plain message")
}
if (SHOTS) for (const w of [390, 1280, 1440]) for (const mode of ["light", "dark"]) {
	const p = await open(w, mode); await p.goto(base + "#/accounts"); await p.waitForTimeout(3500)
	await p.screenshot({ path: `${SHOTS}/accounts-${w}-${mode}.png`, fullPage: false })
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
