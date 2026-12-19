// Stake page flows against the mock chain and mock wallet: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/stake-flow.mjs http://127.0.0.1:4174/        (needs CHROME; about a minute)
// Silt Wallet takes no batch from a page, so staking is up to two approvals; nothing may stop quietly in between.
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const open = async (init) => {
	const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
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
const status = async (p) => (await p.locator("main [role=status]").innerText().catch(() => "")).replace(/\s+/g, " ")
const body = async (p) => (await p.locator(".mock-wallet-body").first().innerText().catch(() => null))
const start = async (init, amount) => {
	const p = await open(init)
	await p.goto(base + "#/stake"); await p.waitForTimeout(2500); await connect(p)
	await p.goto(base + "#/stake"); await p.waitForTimeout(3500)
	await p.locator("main input:not([type=checkbox])").first().fill(amount); await p.waitForTimeout(400)
	return p
}
/** Approve (or decline) each wallet prompt in turn; returns the prompt texts seen. */
const run = async (p, answers, wait = 2600) => {
	const seen = []
	for (const yes of answers) {
		for (let i = 0; i < 12 && !(await body(p)); i++) await p.waitForTimeout(500)
		const t = await body(p); if (!t) break
		seen.push(t)
		await p.getByRole("button", { name: yes ? /Approve/ : /Reject/ }).first().click(); await p.waitForTimeout(wait)
	}
	await p.waitForTimeout(1500)
	return seen
}
const yourStake = async (p) => (await p.locator("main").innerText()).replace(/\s+/g, " ")

{ // A. first stake: two approvals, bond then nominate
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 0 }, "100")
	await p.getByRole("button", { name: /^Stake 100/ }).click(); await p.waitForTimeout(600)
	const seen = await run(p, [true, true])
	ok(seen.length === 2 && /^Stake 100/.test(seen[0]) && /^Stake behind/.test(seen[1]), "A first stake: bond, then nominate (" + seen.join(" / ") + ")")
	await p.waitForTimeout(5000)
	ok(/Your stake is behind/.test(await yourStake(p)), "A the stake ends up behind validators")
}
{ // B. more stake with none chosen: bond_extra, then nominate
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 100 }, "5")
	ok(/not behind any validator|isn.t earning yet/.test(await yourStake(p)), "B the page warns that the stake is behind nobody")
	await p.getByRole("button", { name: /^Stake 5 SILT more/ }).click(); await p.waitForTimeout(600)
	const seen = await run(p, [true, true])
	ok(seen.length === 2 && /more SILT/.test(seen[0]) && /^Stake behind/.test(seen[1]), "B adding stake with no validators: bond_extra, then nominate (" + seen.join(" / ") + ")")
	await p.waitForTimeout(5000)
	ok(/Your stake is behind/.test(await yourStake(p)), "B the stake ends up behind validators")
}
{ // C. more stake with validators: one approval
	const p = await start(null, "5")
	await p.getByRole("button", { name: /^Stake 5 SILT more/ }).click(); await p.waitForTimeout(600)
	const seen = await run(p, [true])
	await p.waitForTimeout(3000)
	ok(seen.length === 1 && /more SILT/.test(seen[0]) && !(await body(p)), "C adding stake with validators: one approval only (" + seen.join(" / ") + ")")
}
{ // D. Finish: bonded and behind nobody
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 100 }, "")
	const fin = p.getByRole("button", { name: /^Finish/ })
	ok(await fin.count() === 1, "D Finish is offered when the stake is behind nobody")
	await fin.click(); await p.waitForTimeout(600)
	const seen = await run(p, [true])
	await p.waitForTimeout(5000)
	ok(seen.length === 1 && /^Stake behind/.test(seen[0]) && /Your stake is behind/.test(await yourStake(p)) && await p.getByRole("button", { name: /^Finish/ }).count() === 0, "D Finish sends the nominate and the banner goes (" + seen.join(" / ") + ")")
}
{ // E. step 2 declined: says so and offers Finish
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 0 }, "100")
	await p.getByRole("button", { name: /^Stake 100/ }).click(); await p.waitForTimeout(600)
	await run(p, [true, false], 2600)
	await p.waitForTimeout(4000)
	const t = await yourStake(p)
	ok(/staked, but not behind a validator/.test(t) && await p.getByRole("button", { name: /^Finish/ }).count() === 1, "E step 2 declined: says what is left and offers Finish")
}
{ // F. the wallet answers step 1 with a status the page doesn't know: it must say so, not stop quietly
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 0 }, "100")
	await p.evaluate(async () => { // the page holds this same object: change its submit
		const inj = await window.injectedWeb3["silt-wallet"].enable()
		const orig = inj.silt.submit.bind(inj.silt)
		inj.silt.submit = (req, cb) => orig(req, (s) => { if (s.status !== "in-block" && s.status !== "final") cb(s) }).then((s) => (s.status === "final" ? { ...s, status: "mystery" } : s)) // the page never hears in-block or final
	})
	await p.getByRole("button", { name: /^Stake 100/ }).click(); await p.waitForTimeout(600)
	const seen = await run(p, [true], 2200)
	await p.waitForTimeout(8000)
	const t = await status(p)
	ok(seen.length === 1 && !(await body(p)) && /Step 1 was sent, but the page didn.t see it confirmed/.test(t) && /Finish|nothing was staked/.test(t), "F unknown wallet status after step 1 is said out loud: " + t.slice(0, 120))
}
const openTable = async (p) => { await p.getByRole("button", { name: /Choose validators myself|Change validators/ }).first().click({ timeout: 1500 }).catch(() => {}); await p.waitForTimeout(700) }
const tick = async (p, i) => { await p.getByRole("checkbox").nth(i).check({ force: true }); await p.waitForTimeout(300) }
{ // G. one button in the table: the typed amount and the ticked validators (first stake)
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 0 }, "100")
	await openTable(p)
	const hint = await p.locator("main").innerText()
	ok(/Pick up to \d+\./.test(hint) && !/Pick up to 16\./.test(hint), "G 'Pick up to N' counts the validators that can be picked: " + (hint.match(/Pick up to \d+\./) ?? [])[0])
	await tick(p, 0); await p.getByRole("tab", { name: /Waiting/ }).click(); await p.waitForTimeout(400); await tick(p, 0)
	const btn = p.getByRole("button", { name: /^Stake 100 SILT behind 2 validators/ })
	ok(await btn.count() === 1 && !(await btn.isDisabled()), "G one button stakes the amount and the ticked validators")
	await btn.click(); await p.waitForTimeout(600)
	const seen = await run(p, [true, true])
	ok(seen.length === 2 && /^Stake 100/.test(seen[0]) && /^Stake behind 2 validators/.test(seen[1]), "G two approvals in a row (" + seen.join(" / ") + ")")
}
{ // H. already behind validators: nothing to change, then a different set says it replaces
	const p = await start(null, "")
	await openTable(p)
	const t0 = await p.locator("main").innerText()
	ok(/already behind these|Pick a validator first/.test(t0), "H nothing ticked: no action offered")
	const boxes = p.getByRole("checkbox"); const n = await boxes.count()
	let checked = 0; for (let i = 0; i < n; i++) if (await boxes.nth(i).isChecked()) checked++
	ok(checked <= 1, "H (info) boxes checked at start: " + checked)
	await p.getByRole("tab", { name: /Waiting/ }).click(); await p.waitForTimeout(400); await tick(p, 0)
	const t1 = await p.locator("main").innerText()
	ok(/replaces the validators your stake is behind now/.test(t1), "H a different set says it replaces the current validators")
	await p.getByRole("button", { name: /^Stake behind \d+ validator/ }).click(); await p.waitForTimeout(600)
	const seen = await run(p, [true])
	ok(seen.length === 1 && /^Stake behind/.test(seen[0]), "H validators only: one approval (" + seen.join(" / ") + ")")
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close()
process.exit(bad ? 1 : 0)
