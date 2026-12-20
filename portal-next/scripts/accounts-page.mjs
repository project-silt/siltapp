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
	// roles are icons now, with the words in labels and tooltips
	const labels = await p.locator("table tbody [role=img]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))
	ok(["Chain validator", "Waiting to become a chain validator", "Owner of subnet 4", "Stewards (2-of-3)", "Validator on subnet 1", "Miner on subnet 2"].every((x) => labels.includes(x)), "icons carry their words as accessible labels (" + [...new Set(labels)].join(" | ") + ")")
	ok(!/Subnet 4 owner|\bSteward\b/.test(t), "the old text labels are gone")
	const legend = (await p.locator('[aria-label="What the icons mean"]').innerText()).replace(/\s+/g, " ")
	ok(/chain validator.*subnet owner.*subnet validator.*subnet miner.*stewards/.test(legend), "the legend names the five roles in one line: " + legend)
	const shapes = await p.locator('[aria-label="What the icons mean"] svg').evaluateAll((els) => els.map((e) => e.innerHTML))
	ok(new Set(shapes).size === 5, "the five legend icons are five different shapes")
	const rowThree = p.locator("table tbody tr").nth(2)
	ok(await rowThree.locator("[role=img]").count() === 3 && /\+2/.test(await rowThree.innerText()), "an account with 5 roles shows 3 icons and '+2'")
	await rowThree.getByRole("button", { name: /Show all 5 roles/ }).click()
	const pop = (await rowThree.locator("ul").innerText()).replace(/\s+/g, " ")
	ok(/Chain validator.*Owner of subnet 4.*Validator on subnet 3.*Miner on subnet 3.*Miner on subnet 5/.test(pop), "'+2' opens the full list in words: " + pop)
	await p.keyboard.press("Escape")
	ok(await rowThree.locator("ul").count() === 0, "Escape closes it")
	ok(await p.locator("table tbody tr").nth(5).locator("[role=img]").count() === 2, "an account with two roles shows both (no '+N')")
	ok(await p.locator("table tbody tr").nth(3).locator("[role=img]").count() === 0, "an account with no roles shows none")
	const addr3 = (await rowThree.locator("a[href*='/account/']").getAttribute("href")).split("/account/")[1]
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
	await p.goto(base + "#/account/" + addr3); await p.waitForTimeout(4000)
	const head = await p.locator("main [role=img]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))
	ok(head.includes("Chain validator") && head.includes("Owner of subnet 4") && head.includes("Miner on subnet 5"), "the Account page header shows the same icons (" + head.join(" | ") + ")")
}
{ // phone: Rank, Account, Total only
	const p = await open(390)
	await p.goto(base + "#/accounts"); await p.waitForTimeout(3500)
	const vis = await p.locator("table thead th").evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => e.innerText.trim()))
	ok(vis.join("|") === "Rank|Account|Total", "on a phone only Rank, Account and Total show (" + vis.join("|") + ")")
	ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "the phone page does not scroll sideways")
	ok(await p.locator("table tbody tr").nth(2).locator("[role=img]").count() === 3, "phones show the icons in the Account cell")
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
