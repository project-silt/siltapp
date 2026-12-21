// Staking messages (rounds) against the mock chain and mock wallet: `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/staking-notes.mjs http://127.0.0.1:4174/        (needs CHROME; about a minute)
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


const SHOTS = process.argv[3] // a folder for screenshots, if wanted
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }) }
const text = async (p) => (await p.locator("main").innerText()).replace(/\s+/g, " ")

{ // 1. first stake: Lee's confirmation (not late), with the round and a local time
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 0 }, "100")
	await p.getByRole("button", { name: /^Stake 100/ }).click(); await p.waitForTimeout(600)
	await run(p, [true, true], 3500)
	await p.waitForTimeout(3000)
	const t = await text(p)
	ok(/Staked\. Your stake starts earning in round 13, which begins at about [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M \S+\. Each round lasts 24 hours, and its rewards are paid after it ends\./.test(t), "1 first stake: the confirmation names round 13 and a local time")
	await shot(p, "staking-1-first-stake")
}
{ // 2. first stake after the next line-up was set (the chain's CurrentEra is one ahead): round 14 and the "line-up is already set" sentence
	const p = await start(() => { globalThis.__SILT_MOCK_BONDED = 0; globalThis.__SILT_MOCK_LOCKED = true }, "100")
	await p.getByRole("button", { name: /^Stake 100/ }).click(); await p.waitForTimeout(600)
	await run(p, [true, true], 3500)
	await p.waitForTimeout(3000)
	ok(/Staked\. This round’s line-up is already set, so your stake starts earning in round 14, which begins at about [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M \S+\./.test(await text(p)), "2 first stake when the line-up is set: round 14, from the chain")
}
{ // 3. adding stake to an existing one
	const p = await start(null, "5")
	await p.getByRole("button", { name: /^Stake 5 SILT more/ }).click(); await p.waitForTimeout(600)
	await run(p, [true], 3500)
	for (let i = 0; i < 40 && !/Added\./.test(await text(p)); i++) await p.waitForTimeout(1000) // the mock confirms a few blocks later
	ok(/Added\. The extra 5 SILT starts earning in round 13\. The rest keeps earning\./.test(await text(p)), "3 adding stake: 'Added. The extra 5 SILT starts earning in round 13…'")
	await shot(p, "staking-3-added")
}
{ // 5. unstaking: the sentence before confirming, and after
	const p = await start(null, "")
	await p.getByRole("tab", { name: "Unstake" }).click().catch(async () => p.getByText("Unstake", { exact: true }).first().click()); await p.waitForTimeout(600)
	const warn = "Unstaking is instant. This round’s reward is paid only on what stayed staked the whole round."
	ok((await text(p)).includes(warn), "5 unstake: the sentence shows before confirming")
	ok(!/forfeits/.test(await text(p)), "5 the old sentence is gone")
	await shot(p, "staking-5-unstake")
	await p.locator("main input:not([type=checkbox])").first().fill("10"); await p.waitForTimeout(400)
	await p.getByRole("button", { name: /^Unstake 10/ }).click(); await p.waitForTimeout(600)
	await run(p, [true], 3500)
	for (let i = 0; i < 40 && !/Unstaking is instant/.test((await p.locator("main [role=status]").allInnerTexts()).join(" ")); i++) await p.waitForTimeout(1000)
	ok((await p.locator("main [role=status]").allInnerTexts()).join(" ").includes(warn), "5 unstake: and on the confirmation")
}
{ // 6. the restake sentence next to the rewards choice
	const p = await start(null, "")
	ok((await text(p)).includes("On: rewards are added to your stake and earn too. Off: rewards go to your free balance. You can change this any time; it only affects future payouts."), "6 the auto-restake sentence is next to the rewards choice")
	await shot(p, "staking-6-restake")
}
{ // 4. Portfolio status line
	const open2 = async (init) => { const p = await open(init); await p.goto(base + "#/portfolio"); await p.waitForTimeout(2500); await connect(p); await p.goto(base + "#/portfolio"); await p.waitForTimeout(4500); return p }
	let p = await open2(null)
	ok(/Earning since round 12/.test(await text(p)), "4 Portfolio: 'Earning since round 12' once it counts")
	await shot(p, "staking-4-portfolio-earning")
	p = await open2(() => { globalThis.__SILT_MOCK_NOMINATED_IN = 12 })
	ok(/Starts earning in round 13 \(about [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M \S+\)/.test(await text(p)), "4 Portfolio: 'Starts earning in round 13 (about …)' before it counts")
	await shot(p, "staking-4-portfolio-starts")
}
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close(); process.exit(bad ? 1 : 0)
