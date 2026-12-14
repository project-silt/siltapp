// Checks for the polish-4 batch (Subnets name, no hidden table columns, daily return, validators line, payouts, subnet identity and logos). Mock chain.
import { chromium } from "playwright-core"
import fs from "node:fs"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const LOGO = process.env.LOGO_PNG
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w, { logo = true } = {}) => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 } })
	let logoAsks = 0
	if (LOGO) await ctx.route("https://indexer.mock/**", (r) => { logoAsks++; return logo ? r.fulfill({ status: 200, contentType: "image/png", body: fs.readFileSync(LOGO) }) : r.fulfill({ status: 404, body: "{}" }) })
	const p = await ctx.newPage()
	p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()))
	p.logoAsks = () => logoAsks
	return p
}
const connect = async (p) => {
	await p.getByRole("button", { name: /Connect/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).first()
	if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
}
// --- 1 name
{
	const p = await open(1280)
	await p.goto(base + "#/markets"); await p.waitForTimeout(2500)
	ok(p.url().endsWith("#/subnets"), "#/markets goes to #/subnets")
	ok((await p.title()).startsWith("Subnets"), "tab title is Subnets: " + (await p.title()))
	ok((await p.locator("h1").first().innerText()) === "Subnets", "banner title is Subnets")
	ok((await p.locator("header nav a", { hasText: "Subnets" }).count()) === 1 && (await p.locator("header nav a", { hasText: "Markets" }).count()) === 0, "menu says Subnets, not Markets")
	ok(!/\/ SILT/.test(await p.locator("main").innerText()), "no “/ SILT” after names on Subnets")
	const heads = (await p.locator("thead th").allInnerTexts()).map((h) => h.replace(/[⇅▲▼]/g, "").trim())
	ok(["Subnet", "Market cap", "Price", "24 h", "7 d trend", "Depth", "24 h volume", "Owner"].every((h) => heads.some((x) => x.startsWith(h))), "every column is there at 1280: " + heads.join(" | "))
}
// --- 2 no hidden columns at medium and small widths
for (const w of [1100, 900, 700, 390, 320]) {
	const p = await open(w)
	await p.goto(base + "#/subnets"); await p.waitForTimeout(3000)
	const cols = await p.evaluate(() => [...document.querySelectorAll("thead th")].map((th) => ({ t: th.innerText.replace(/[⇅▲▼]/g, "").trim(), shown: getComputedStyle(th).display !== "none", x: th.getBoundingClientRect().x, r: th.getBoundingClientRect().right })))
	ok(cols.every((c) => c.shown), `${w}: no column is hidden (${cols.length})`)
	const cap = cols.find((c) => c.t.startsWith("Market cap"))
	ok(cap && cap.r <= w + 1, `${w}: Market cap is in view without scrolling (right edge ${Math.round(cap?.r)})`)
	const overflow = await p.evaluate(() => { const s = document.querySelector("table")?.closest(".overflow-x-auto"); return s ? s.scrollWidth - s.clientWidth : 0 })
	const hint = await p.locator("[data-scroll-hint]").count()
	ok(overflow <= 4 || hint === 1, `${w}: the table ${overflow > 4 ? "scrolls sideways and says so" : "fits"}`)
	if (overflow > 4) {
		const name = p.locator("tbody tr").first().locator("td").first()
		const before = (await name.boundingBox()).x
		await p.evaluate(() => { document.querySelector("table").closest(".overflow-x-auto").scrollLeft = 300 }); await p.waitForTimeout(200)
		const after = (await name.boundingBox()).x
		const geo = await p.evaluate(() => {
			const tbl = document.querySelector("main table"), th = tbl.querySelector("thead th"), tds = [...tbl.querySelectorAll("tbody tr")].map((r) => r.querySelector("td")).filter((td) => { const q = td.getBoundingClientRect(); return q.top > 60 && q.bottom < innerHeight })
			const bad = []
			for (const td of [th, ...tds]) {
				const r = td.getBoundingClientRect()
				if (r.width < 125) bad.push("narrow " + Math.round(r.width))
				for (const el of td.querySelectorAll("b, span, a")) { const q = el.getBoundingClientRect(); if (q.width && q.right > r.right + 1) bad.push("text runs out of the cell: " + el.textContent.slice(0, 20)) }
				for (const [fx, fy] of [[0.05, 0.5], [0.5, 0.5], [0.97, 0.5], [0.97, 0.2], [0.97, 0.8]]) { const e = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); if (e && !td.contains(e)) bad.push("something else shows through the pinned cell: " + (e.textContent || e.tagName).slice(0, 20)) }
				const left = document.elementFromPoint(Math.max(1, r.left - 8), r.top + r.height / 2); if (left && !td.contains(left) && !left.closest("table") === false && left.closest("td,th") && left.closest("td,th") !== td) bad.push("strip left of the pinned cell shows " + (left.textContent || "").slice(0, 20))
			}
			return bad
		})
		ok(geo.length === 0, `${w}: pinned subnet column is wide enough, covers what scrolls under it, and nothing runs out of it ` + geo.slice(0, 3).join("; "))
		ok(Math.abs(before - after) < 2, `${w}: the subnet name stays put while scrolling sideways (${Math.round(before)} → ${Math.round(after)})`)
	}
	ok(!(await p.locator("main").innerText()).match(/Vol \d/), `${w}: no “Vol 71.16 SILT” squeezed under the price`)
	ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${w}: page has no sideways scroll`)
}
// --- 3 stake
{
	const p = await open(1280)
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	const t = await p.locator("main").innerText()
	ok(/Return now/.test(t) && /≈ [\d,.]+% a day/.test(t), "Return now is a daily figure: " + (t.match(/≈ [\d,.]+% a day/)?.[0] ?? "none"))
	ok(!/not meaningful/i.test(t), "no “not meaningful” on Stake")
	await connect(p)
	await p.locator('input[inputmode="decimal"]').first().fill("1000"); await p.waitForTimeout(400)
	const t2a = await p.locator("main").innerText()
	ok(/Silt’s payout service pays rewards every day\./.test(t2a), "one line: Silt’s payout service pays rewards every day.")
	ok(!/\bClaim\b|expire|unclaimed/i.test(t2a), "no Claim button, no expiry wording")
	ok(/Pay out now/.test(t2a) && /Some of your rewards haven’t been paid for more than 2 days/.test(t2a), "Pay out now shows for a round found unpaid on the chain (mock round 7, more than 2 days late)")
	if (await p.getByRole("button", { name: "Stop backing" }).count()) { await p.getByRole("button", { name: "Stop backing" }).click(); await p.getByRole("button", { name: "Approve" }).click({ timeout: 5000 }).catch(() => {}); await p.getByText(/Validators: \d+ chosen/).waitFor({ timeout: 20000 }).catch(() => {}) } // no validators chosen yet: the "chosen for you" view
	const t2 = await p.locator("main").innerText()
	ok(/a day, after validator commission · falls as more SILT is staked/.test(t2), "calculator shows the daily return and that it falls")
	ok(!/not meaningful/i.test(t2), "no “not meaningful” in the calculator")
	ok(/Lowest commission first, spread so smaller validators get more, which earns more per SILT/.test(t2), "validators line is the one short sentence")
	const toggle = p.getByRole("button", { name: "Show validators" })
	ok(await toggle.count() === 1, "“Show validators” toggle is there")
	{ const a = await toggle.boundingBox(), c = await p.getByRole("button", { name: /Choose validators myself/ }).boundingBox(); ok(a && c && (c.y > a.y + 10 || c.x > a.x + a.width + 8), "the two links under the validators line are separate lines") }
	ok(!/Earning now|None are active yet/.test(t2), "names are hidden until asked")
	await toggle.click(); await p.waitForTimeout(200)
	ok(/Earning now|None are active yet|Waiting/.test(await p.locator("main").innerText()) && (await p.getByRole("button", { name: "Hide validators" }).count()) === 1, "names appear after Show validators")
	const fs2 = await p.evaluate(() => [...document.querySelectorAll("main p")].filter((e) => /payout service pays rewards|Lowest commission first/.test(e.textContent)).map((e) => parseFloat(getComputedStyle(e).fontSize)))
	ok(fs2.length >= 2 && fs2.every((x) => x >= 17), "description text on Stake is 17 px or more: " + fs2.join(", "))
}
// --- 4 subnet identity
{
	const p = await open(1280)
	await p.goto(base + "#/subnets/1"); await p.waitForTimeout(3500)
	const links = await p.locator('ul[aria-label="Links from the subnet owner"] a').evaluateAll((as) => as.map((a) => ({ t: a.innerText.replace(/\s+/g, " "), h: a.href, rel: a.rel, target: a.target })))
	ok(links.length === 4 && links.every((l) => /^https:\/\/|^mailto:/.test(l.h) && l.rel.includes("noopener") && l.target === "_blank"), "four safe links on the subnet page: " + links.map((l) => l.h).join(" "))
	ok(links.some((l) => l.h === "https://github.com/stocktensor/forecasts") && links.some((l) => l.h === "https://discord.gg/stocktensor") && links.some((l) => l.h === "mailto:hello@stocktensor.example"), "bare GitHub, Discord and email entries become the right links")
	ok((await p.locator("h1 img").count()) === 1, "the logo shows in the subnet title (through the cache address)")
	ok(p.logoAsks() > 0, "the logo was asked for from the indexer cache address only")
	const reqs = []; p.on("request", (r) => reqs.push(r.url()))
	await p.goto(base + "#/subnets"); await p.waitForTimeout(3500)
	ok((await p.locator("tbody img").count()) >= 2, "logos show in the list for subnets that have one: " + (await p.locator("tbody img").count()))
	ok(reqs.every((u) => !/stocktensor\.example|vectors\.example/.test(u)), "no request to a subnet owner's own site")
	await p.goto(base + "#/subnets/4"); await p.waitForTimeout(2500)
	ok((await p.locator('ul[aria-label="Links from the subnet owner"]').count()) === 0 && (await p.locator("h1 img").count()) === 0, "a subnet with no identity shows no links and a letter")
	// logo fails → letter
	const q = await open(1280, { logo: false })
	await q.goto(base + "#/subnets/1"); await q.waitForTimeout(3000)
	ok((await q.locator("h1 img").count()) === 0 && (await q.locator("h1").innerText()).length > 0, "a logo that can't be loaded falls back to the letter")
	// editor only for the owner
	ok((await p.getByRole("button", { name: "Edit identity" }).count()) === 0, "no Edit identity for a visitor")
}
// --- 5 owner edit: the mock wallet owns SN8
{
	const p = await open(1280)
	await p.goto(base + "#/subnets"); await p.waitForTimeout(2500)
	await connect(p)
	await p.goto(base + "#/subnets/8"); await p.waitForTimeout(3000)
	ok(await p.getByRole("button", { name: "Edit identity" }).count() === 1, "the owner of a subnet sees Edit identity (SN8, owned by the mock wallet)")
	await p.getByRole("button", { name: "Edit identity" }).click(); await p.waitForTimeout(300)
	const t = await p.locator("main").innerText()
	ok(/siltcli hparams set-identity/.test(t) && /needs the next Silt Wallet/.test(t), "the owner is pointed to siltcli (the wallet can't sign this yet)")
	ok(await p.getByRole("button", { name: "Save to the chain" }).count() === 0, "no Save button that the wallet would refuse")
	await p.screenshot({ path: (process.env.SHOTS ?? "/tmp") + "/owner-edit.png", fullPage: true }).catch(() => {})
}
await b.close()
if (errs.length) console.log("console errors:", [...new Set(errs)].slice(0, 4))
console.log(bad ? `FAIL: ${bad}` : "all ok", errs.length ? "" : "· no console errors")
process.exit(bad ? 1 : 0)
