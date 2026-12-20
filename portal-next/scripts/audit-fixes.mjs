// Checks for the W7 audit fixes (SA-2 … SA-8). Mock chain: run against `pnpm build:test` served on 4174.
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w = 1280, init) => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 } })
	if (init) await ctx.addInitScript(init)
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
	ok(/Your account \(the coldkey\) owns the subnet/.test(t), "SA-2 Register says the connected account (coldkey) owns the subnet")
	ok(/hotkey/i.test(t) && !/Owner’s Silt address/.test(t) && !/Who owns the subnet/.test(t), "SA-2 the field is called the subnet’s hotkey, not “Owner’s Silt address”")
}
if (want("sa3")) {
	const p = await open()
	await p.goto(base + "#/trade/1/advanced"); await p.waitForTimeout(3500)
	await connect(p)
	await p.goto(base + "#/trade/1/advanced"); await p.waitForTimeout(3500)
	// a limit buy far above every ask: the chain spends everything it is sent while asks are at or below the limit
	await p.getByLabel("Price in SILT").fill("1000"); await p.getByLabel("Amount").fill("1")
	await p.waitForTimeout(600)
	const t = await p.locator("main").innerText()
	ok(/Most it spends now/.test(t) && /May buy up to/.test(t), "SA-3 a crossing limit buy shows the most it spends and what it may buy")
	ok(/spends all [\d,.]+ SILT this order sends/.test(t) && /use a Market order/.test(t), "SA-3 the warning says it can buy more than typed and points to Market")
	ok(!/Fills now/.test(t), "SA-3 no “Fills now: 1” for a buy")
	const spends = Number((t.match(/Most it spends now\s*([\d,.]+) SILT/) ?? [])[1]?.replace(/,/g, ""))
	const total = Number((t.match(/Total\s*([\d,.]+) SILT/) ?? [])[1]?.replace(/,/g, ""))
	ok(spends > 0 && total > 0 && spends <= total + 1e-6, `SA-3 most it spends (${spends}) is the SILT actually sent (Total ${total}) or less`)
	await p.screenshot({ path: (process.env.SHOTS ?? "/tmp") + "/sa3.png" }).catch(() => {})
}
if (want("sa4")) {
	const p = await open()
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	await connect(p)
	await p.goto(base + "#/stake"); await p.waitForTimeout(3500)
	let t = await p.locator("main").innerText()
	ok(/Silt’s payout service pays rewards every day\. If one is ever late, anyone can trigger it\./.test(t), "SA-4 wording: payout service normally pays daily, anyone can trigger it")
	ok(!/paid automatically/.test(t), "SA-4 no “paid automatically” claim")
	ok(await p.getByRole("button", { name: "Pay out now" }).count() === 1, "SA-4 a round found unpaid (not claimed by the indexer) shows Pay out now")
	ok(/not yet|not paid yet/.test(t), "SA-4 the unpaid round has no amount, it says not paid yet")
	await p.getByRole("button", { name: "Pay out now" }).click(); await p.waitForTimeout(500)
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(2500)
	t = await p.locator("main").innerText()
	ok(await p.getByRole("button", { name: "Pay out now" }).count() === 0, "SA-4 after paying, the button is gone")
}
if (want("sa5")) {
	const p = await open(1280, () => { globalThis.__SILT_MOCK_PAYEE = { Account: "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY" } })
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	await connect(p)
	await p.goto(base + "#/stake"); await p.waitForTimeout(3500)
	const t = await p.locator("main").innerText()
	ok(/Paid to another account \(5Grwv…KutQY\)/.test(t) && /go somewhere other than your stake or free balance/.test(t), "SA-5 another payee is shown for what it is, not as “Add rewards to my stake”")
	ok(await p.locator('input[name="where-rewards-go"]:checked').count() === 0, "SA-5 neither radio is pre-selected when the payee is another account")
	ok(await p.getByRole("button", { name: "Save this choice" }).count() === 0, "SA-5 no Save until a choice is made")
	await p.getByLabel(/Pay to my free balance/).check(); await p.waitForTimeout(300)
	ok(await p.getByRole("button", { name: "Save this choice" }).count() === 1, "SA-5 choosing one allows Save")
	await p.getByRole("button", { name: "Save this choice" }).click(); await p.waitForTimeout(500)
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(2500)
	const t2 = await p.locator("main").innerText()
	ok(!/go somewhere other than your stake/.test(t2), "SA-5 after saving, the warning is gone")
	const q = await open()
	await q.goto(base + "#/stake"); await q.waitForTimeout(2500); await connect(q); await q.goto(base + "#/stake"); await q.waitForTimeout(3500)
	ok(await q.locator('input[name="where-rewards-go"]:checked').count() === 1 && !/go somewhere other than/.test(await q.locator("main").innerText()), "SA-5 a normal payee (stake) shows no warning and one choice selected")
}
if (want("sa6")) {
	const V = "5DAAnrj7VHTznn2AWBemMuyBwZWs6FNFjdyVXUeYum3PTXFy" // quarry, 3 %
	const p = await open()
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	await connect(p)
	await p.goto(base + "#/stake?validator=" + V); await p.waitForTimeout(3500)
	let t = await p.locator("main").innerText()
	ok(/This validator came from a link, not from you/.test(t) && /quarry/.test(t) && t.includes(V) && /commission 3\.00%/.test(t), "SA-6 a ?validator= link shows the name, address and commission and says it came from a link")
	ok(/replaces the validators your stake is behind now/.test(t), "SA-6 it says backing it replaces the current validators")
	// no current validators: the same notice, no “replaces” sentence, and not called “chosen by you”
	await p.goto(base + "#/stake"); await p.waitForTimeout(1500)
	await p.getByRole("button", { name: /Stop backing/ }).first().click(); await p.waitForTimeout(500)
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(2500)
	await p.goto(base + "#/stake?validator=" + V); await p.waitForTimeout(3500)
	t = await p.locator("main").innerText()
	ok(/came from a link/.test(t) && !/replaces the validators/.test(t) && /Validators: 1 from a link/.test(t) && !/chosen by you/.test(t), "SA-6 with no current validators it says “from a link”, not “chosen by you”")
}
// W7 review of cee6a1c: (b) a stalled confirmation unlocks the page and says so; (c) the first-stake bond's late "Done." must not overwrite step 2.
if (want("sa8b")) {
	const p = await open(1280, () => { globalThis.__SILT_SLOW_MS = 3000 })
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	await connect(p)
	await p.goto(base + "#/stake"); await p.waitForTimeout(3500)
	await p.getByRole("button", { name: "Pay out now" }).click(); await p.waitForTimeout(3600)
	// the wallet window has been open longer than the stall timer: waiting for the person is not a stall, the page stays locked
	ok(await p.getByText(/Still waiting\./).count() === 0 && await p.locator("main button:visible", { hasText: /Stop backing/ }).first().isDisabled(), "SA-8b an open wallet window does not start the stall clock: still locked, no 'Still waiting'")
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(4300)
	ok(await p.getByText(/Still waiting\./).count() === 1, "SA-8b a stalled confirmation says 'Still waiting' and points to the transaction")
	const stakeBtn = p.locator("main button:visible", { hasText: /^Stake/ }).first()
	ok(await p.locator("main button:visible", { hasText: /Stop backing/ }).first().isDisabled() === false, "SA-8b the page is unlocked again after the wait")
	await p.waitForTimeout(4500)
	ok(await p.getByText(/Done\./).count() === 1, "SA-8b the real confirmation still shows when it arrives")
	// (c) first stake: bond, then nominate. Step 2's status stays after the bond's own Done.
	const q = await open(1280, () => { globalThis.__SILT_MOCK_BONDED = 0 })
	await q.goto(base + "#/stake"); await q.waitForTimeout(2500); await connect(q)
	await q.goto(base + "#/stake"); await q.waitForTimeout(3500)
	await q.locator("main input[inputmode], main input[type=text], main input:not([type=checkbox])").first().fill("100"); await q.waitForTimeout(400)
	await q.getByRole("button", { name: /^Stake 100/ }).click(); await q.waitForTimeout(600)
	await q.getByRole("button", { name: /Approve/ }).first().click(); await q.waitForTimeout(2500)
	const prompt2 = q.getByRole("button", { name: /Approve/ }).first()
	ok(await prompt2.count() === 1 && /Step 2 of 2/.test(await q.locator("main [role=status]").innerText()), "SA-8c step 2 is waiting for approval")
	await q.waitForTimeout(4500) // the bond's own final arrives meanwhile
	ok(/Step 2 of 2/.test(await q.locator("main [role=status]").innerText()), "SA-8c the bond's late Done does not overwrite step 2: " + (await q.locator("main [role=status]").innerText()).replace(/\s+/g, " ").slice(0, 90))
}

if (want("sa8")) {
	const p = await open()
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500)
	await connect(p)
	await p.goto(base + "#/stake"); await p.waitForTimeout(3500)
	await p.getByRole("button", { name: "Pay out now" }).click(); await p.waitForTimeout(600)
	// the wallet request is open (not approved yet): nothing on the page that sends may be clickable
	ok(await p.getByRole("button", { name: "Pay out now" }).isDisabled(), "SA-8 Stake: Pay out now is locked while a request is open in the wallet")
	const locked = await p.locator("main button:visible").evaluateAll((bs) => bs.filter((b) => !b.closest("[role=tablist]") && /^(Stake|Unstake|Stake behind|Save this choice|Finish)/.test(b.textContent.trim())).map((b) => [b.textContent.trim().slice(0, 24), b.disabled]))
	ok(locked.length > 0 && locked.every(([, d]) => d), "SA-8 Stake: every send button is locked: " + JSON.stringify(locked))
	await p.getByRole("button", { name: /Approve/ }).first().click(); await p.waitForTimeout(2000)
	// W3's finding: while the page says "In a block: waiting for confirmation" the wallet request is still open, so the buttons must still be locked
	ok(await p.getByText(/In a block: waiting for confirmation/).count() === 1, "SA-8 Stake: the page is at 'In a block: waiting for confirmation'")
	const mid = await p.locator("main button:visible").evaluateAll((bs) => bs.filter((b) => !b.closest("[role=tablist]") && /^(Stake|Unstake|Stake behind|Save this choice|Finish|Stop backing)/.test(b.textContent.trim())).map((b) => [b.textContent.trim().slice(0, 30), b.disabled || b.getAttribute("aria-disabled") === "true"]))
	ok(mid.length > 0 && mid.every(([, d]) => d), "SA-8 Stake: send buttons stay locked until Done: " + JSON.stringify(mid))
	await p.waitForTimeout(4500)
	ok(await p.getByText(/Done\./).count() === 1, "SA-8 Stake: then the page says Done.")
	ok(await p.getByRole("button", { name: "Pay out now" }).count() === 0, "SA-8 Stake: after the request ends the page works again")
	const q = await open()
	await q.goto(base + "#/trade/1/advanced"); await q.waitForTimeout(2500); await connect(q); await q.goto(base + "#/trade/1/advanced"); await q.waitForTimeout(3500)
	await q.getByLabel("Price in SILT").fill("0.0001"); await q.getByLabel("Amount").fill("1"); await q.waitForTimeout(500)
	await q.getByRole("button", { name: /Place buy order/ }).click(); await q.waitForTimeout(600)
	const btn = q.getByRole("button", { name: /Waiting for Silt Wallet/ })
	ok(await btn.count() === 1 && await btn.isDisabled(), "SA-8 Advanced: the order button is locked and says it is waiting for the wallet")
	await q.getByRole("button", { name: /Approve/ }).first().click(); await q.waitForTimeout(2500)
	ok(await q.getByRole("button", { name: /Waiting for Silt Wallet/ }).count() === 0, "SA-8 Advanced: unlocked again after the request ends")
}
await b.close()
if (errs.length) console.log("page errors:", [...new Set(errs)].slice(0, 4))
console.log(bad ? `FAIL: ${bad}` : "all ok")
process.exit(bad ? 1 : 0)
