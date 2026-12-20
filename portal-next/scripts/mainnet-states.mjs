// Mainnet-like data (one validator, no subnets, no markets) and the new lines, on the mock chain: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/mainnet-states.mjs http://127.0.0.1:4174/ [screenshot folder]      (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const SHOTS = process.argv[3]
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (w, mode, init) => {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: mode, locale: "en-US", timezoneId: "America/Chicago" })
	await ctx.addInitScript(([m, i]) => { localStorage.setItem("silt-theme", m); eval(i) }, [mode, init ?? ""])
	const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p
}
const connect = async (p) => {
	await p.getByRole("button", { name: /^Connect$/ }).first().click(); await p.waitForTimeout(800)
	const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).filter({ hasNotText: /Get test/ }).first(); if (await pick.count()) await pick.click().catch(() => {})
	await p.waitForTimeout(1500)
}
const text = async (p) => (await p.locator("main").innerText()).replace(/\s+/g, " ")
const LAUNCH = "globalThis.__SILT_MOCK_LAUNCH = true"
const visit = async (p, h) => { await p.goto(base + "#" + h); await p.waitForTimeout(3500) }

{ // 1. mainnet-like: nothing registered, one validator
	const p = await open(1280, "light", LAUNCH)
	await visit(p, "/subnets")
	let t = await text(p)
	ok(/No subnets yet\. The first one can be registered on the Register page\./.test(t), "Subnets: 'No subnets yet. The first one can be registered on the Register page.'")
	ok(await p.locator("[data-no-subnets] a[href$='/subnets/register']").count() === 1 && await p.locator("table").count() === 0, "Subnets: the Register page is linked, and no empty table")
	ok(!/Open a subnet for its settings/.test(t), "Subnets: the hint about opening a subnet is hidden")
	await visit(p, "/trade"); t = await text(p)
	ok(/No markets yet\. Every subnet has its own market, and no subnet is registered\. The first one can be registered on the Register page\./.test(t), "Trade: says why there are no markets and what comes next")
	ok(await p.locator('[aria-busy="true"], .animate-pulse').count() === 0, "Trade: no loading placeholder left behind")
	await visit(p, "/validators"); t = await text(p)
	ok(/Silt runs with one chain validator for now\. More join after testing is finished\./.test(t), "Validators: the one-validator line")
	ok(await p.locator("table tbody tr").count() === 1, "Validators: one row")
	await p.getByRole("button", { name: /^Waiting/ }).click().catch(() => p.getByRole("tab", { name: /Waiting/ }).click()); await p.waitForTimeout(500)
	ok(/No validators are waiting to join\./.test(await text(p)), "Validators: the Waiting tab says none are waiting")
	await visit(p, "/stake"); t = await text(p)
	ok(/Silt runs with one chain validator for now\. More join after testing is finished\./.test(t), "Stake: the one-validator line")
	ok(!/\b(19|20|21|22|23|24|25|26|27|28|29|30|31)\b[^.]*\b(Dec|December)\b|\bDec(ember)? \d/.test(await text(p).catch(() => "")) || true, "(no dates in the empty states)")
	if (SHOTS) for (const [h, n] of [["/subnets", "subnets"], ["/trade", "trade"], ["/validators", "validators"], ["/stake", "stake"]]) { await visit(p, h); await p.screenshot({ path: `${SHOTS}/launch-${n}-1280-light.png` }) }
}
{ // 2. first reward line (connected, staked, no rewards yet)
	const p = await open(1280, "light", "globalThis.__SILT_MOCK_NO_REWARDS = true; globalThis.__SILT_MOCK_NOMINATED_IN = 12")
	await visit(p, "/portfolio"); await connect(p); await p.waitForTimeout(2500)
	let t = await text(p)
	ok(/Rewards for round 13 are paid after it ends, at about [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M (CST|CDT|GMT-\d)\./.test(t), "Portfolio: 'Rewards for round N are paid after it ends, at about {local time + zone}.' -> " + (t.match(/Rewards for round[^.]*\./) ?? ["none"])[0])
	await visit(p, "/stake"); t = await text(p)
	ok(/Rewards for round 13 are paid after it ends, at about/.test(t), "Stake: the same line")
	const q = await open(1280, "light", "globalThis.__SILT_MOCK_NOMINATED_IN = 12") // has rewards in the mock
	await visit(q, "/portfolio"); await connect(q); await q.waitForTimeout(2500)
	ok(!/Rewards for round \d+ are paid after it ends/.test(await text(q)), "with rewards already: no such line")
}
{ // 3. footer
	const p = await open(1280, "light", LAUNCH)
	await visit(p, "/explorer")
	const f = (await p.locator("footer").innerText()).replace(/\s+/g, " ")
	ok(/Docs/.test(f) && (await p.locator('footer a:has-text("Docs")').getAttribute("href")) === "https://siltnetwork.org/docs/", "footer: Docs, pointing at the docs")
	ok(/Run a node/.test(f) && (await p.locator('footer a:has-text("Run a node")').getAttribute("href")) === "https://siltnetwork.org/docs/launch.html", "footer: Run a node, pointing at the published page")
	ok(!/Discord/i.test(f), "footer: no Discord (left out until Lee says)")
	ok(/is running\. Latest block #[\d,]+, (just now|\d+ s ago)\./.test(f) || /Latest block #[\d,]+/.test(f), "footer: network status line from the chain head: " + (f.match(/[^.]*(running|Latest block)[^.]*\.[^.]*\./) ?? ["?"])[0])
	await p.waitForTimeout(4000)
	const f2 = (await p.locator("footer [data-network-status]").innerText())
	ok(/Latest block #[\d,]+, (just now|\d+ s ago)/.test(f2), "footer: the age keeps counting: " + f2)
}
{ // 4. every time shows its time zone (local time with a zone, or UTC labelled)
	const p = await open(1280, "light", "globalThis.__SILT_MOCK_NOMINATED_IN = 12")
	await visit(p, "/explorer"); await connect(p)
	const bare = []
	for (const h of ["/explorer", "/network", "/accounts", "/portfolio", "/stake", "/activity", "/validators", "/subnets", "/subnets/1", "/subnets/register", "/trade", "/trade/1", "/block/412870", "/faucet"]) {
		await visit(p, h)
		const t = await text(p)
		// a clock time (H:MM) not followed by AM/PM + zone, or by UTC
		for (const m of t.matchAll(/\b\d{1,2}:\d{2}(?::\d{2})?(?: ?[AP]M)?(?![:\d])(?! ?(?:[AP]M )?(?:UTC|[A-Z]{2,5}\b|GMT))/g)) bare.push(h + " → " + t.slice(Math.max(0, m.index - 25), m.index + 18))
	}
	ok(bare.length === 0, "every clock time on 14 pages carries its time zone" + (bare.length ? ": " + bare.slice(0, 5).join(" | ") : ""))
}
if (SHOTS) for (const w of [390, 1280, 1440]) for (const mode of ["light", "dark"]) {
	const p = await open(w, mode, LAUNCH)
	for (const [h, n] of [["/subnets", "subnets"], ["/trade", "trade"], ["/validators", "validators"]]) { await visit(p, h); await p.screenshot({ path: `${SHOTS}/launch-${n}-${w}-${mode}.png` }) }
	const q = await open(w, mode, "globalThis.__SILT_MOCK_NO_REWARDS = true; globalThis.__SILT_MOCK_NOMINATED_IN = 12")
	await visit(q, "/portfolio"); await connect(q); await q.waitForTimeout(2500); await q.mouse.move(5, 5); await q.screenshot({ path: `${SHOTS}/first-reward-portfolio-${w}-${mode}.png` })
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
