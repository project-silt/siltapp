// Silt Console, Extrinsics tab, against the real testnet metadata, with a stand-in wallet injected by the test (never in the build).
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4175/console.html?net=testnet"
const GENESIS = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
const ACCT = "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const run = async (opts, fn) => {
	const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const p = await ctx.newPage(); const errs = []
	p.on("pageerror", (e) => errs.push(e.message))
	if (opts) { await p.addInitScript(`window.__MOCK_WALLET__ = ${JSON.stringify(opts)}`); await p.addInitScript({ path: new URL("../test-support/mock-wallet.js", import.meta.url).pathname }) }
	await p.goto(base + "#/extrinsics"); await p.waitForSelector("[data-x-pallet]", { timeout: 40000 })
	await fn(p); ok(errs.length === 0, "no page errors " + errs.join("; ")); await ctx.close()
}
const pick = async (p, pallet, method) => { await p.selectOption("[data-x-pallet]", pallet); await p.selectOption("[data-x-call]", method) }
// 1. No wallet: build and preview work, Send is off with a reason
await run(null, async (p) => {
	const ps = (await p.locator("[data-x-pallet] option").allInnerTexts()).join(); ok(ps === "System,Balances,SubtensorModule,Commitments,OrderBook,Staking,Session", "without a wallet only the kept pallets are listed: " + ps)
	for (const [pal, hidden] of [["Staking", "force_unstake"], ["SubtensorModule", "swap_coldkey"], ["Balances", "force_transfer"]]) { await p.selectOption("[data-x-pallet]", pal); ok(!(await p.locator("[data-x-call] option").allInnerTexts()).includes(hidden), `${pal}.${hidden} is hidden`) }
	ok(/calls .*are hidden here/.test(await p.locator("[data-extrinsics]").innerText()), "the page says some calls are hidden")
	await pick(p, "Balances", "transfer_keep_alive")
	ok(await p.locator("[data-x-problem]").count() === 1, "an empty form shows what to fix, no preview yet")
	await p.fill("[data-x-field=dest]", ACCT); await p.fill("[data-x-field=value]", "1500000000")
	await p.waitForSelector("[data-x-args]")
	const args = JSON.parse(await p.locator("[data-x-args]").innerText())
	ok(args.dest === ACCT && args.value === "1500000000", "preview arguments: " + JSON.stringify(args))
	ok(/= 1\.5 SILT/.test(await p.locator("[data-x-reading]").innerText()), "the amount reads as 1.5 SILT")
	ok(/^0x[0-9a-f]+$/.test(await p.locator("[data-x-bytes]").innerText()), "call bytes shown")
	ok(await p.locator("[data-x-send]").isDisabled() && /Connect Silt Wallet/.test(await p.locator("[data-x-why]").innerText()), "Send is off and says to connect")
	await p.fill("[data-x-field=value]", "1.5"); ok(/whole number/.test(await p.locator("[data-x-problem]").innerText()), "a decimal amount is refused with a plain reason")
	await p.fill("[data-x-field=value]", "9".repeat(40)); ok(/between/.test(await p.locator("[data-x-problem]").innerText()), "an out-of-range number is refused")
})
// 2. Wallet connected: only the calls the wallet offers, send goes through silt.submit with the right request
await run({}, async (p) => {
	await p.goto(base + "#/accounts"); await p.click("[data-connect]"); await p.waitForSelector("[data-account-row]"); await p.goto(base + "#/extrinsics")
	await p.waitForSelector("[data-x-pallet]")
	const pallets = await p.locator("[data-x-pallet] option").allInnerTexts(); ok(pallets.join() === "Balances,Staking", "only the wallet's offered pallets: " + pallets)
	await pick(p, "Balances", "transfer_keep_alive")
	ok((await p.locator("[data-x-call] option").allInnerTexts()).join() === "transfer_keep_alive", "only the offered call in Balances")
	await p.fill("[data-x-field=dest]", ACCT); await p.fill("[data-x-field=value]", "2000000000"); await p.waitForSelector("[data-x-args]")
	ok(await p.locator("[data-x-send]").isEnabled(), "Send is on")
	await p.click("[data-x-send]"); await p.waitForSelector("[data-x-status=final]")
	const sub = await p.evaluate(() => __mockCalls.filter((c) => c[0] === "submit").map((c) => c[1]))
	ok(sub.length === 1, "one submit call")
	ok(sub[0].address === "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7" && sub[0].genesisHash === "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534", "submit carries the account and the page's genesis")
	ok(sub[0].call.pallet === "Balances" && sub[0].call.method === "transfer_keep_alive" && sub[0].call.args.value === "2000000000" && sub[0].call.args.dest === "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7", "submit carries exactly the previewed call: " + JSON.stringify(sub[0].call))
	ok(/Waiting for your approval/.test(await p.locator("[data-x-status] .c-steps").innerText()), "the steps show the wallet approval, then Final")
	ok(/Fee\s*0\.0015 SILT/.test(await p.locator("[data-x-status]").innerText()), "the fee reads 0.0015 SILT")
	// a failure from the wallet is shown plainly
})
await run({ submitStatus: "failed", error: { code: "ChainError", message: "Balances.InsufficientBalance" } }, async (p) => {
	await p.goto(base + "#/accounts"); await p.click("[data-connect]"); await p.waitForSelector("[data-account-row]"); await p.goto(base + "#/extrinsics"); await p.waitForSelector("[data-x-pallet]")
	await pick(p, "Balances", "transfer_keep_alive"); await p.fill("[data-x-field=dest]", ACCT); await p.fill("[data-x-field=value]", "1"); await p.click("[data-x-send]")
	await p.waitForSelector("[data-x-status=failed]"); ok(/ChainError: Balances\.InsufficientBalance/.test(await p.locator("[data-x-status]").innerText()), "a chain error is shown with its code and message")
})
// 3. Wallet on another network: Send is off
await run({ genesis: "0x" + "11".repeat(32) }, async (p) => {
	await p.goto(base + "#/accounts"); await p.click("[data-connect]"); await p.waitForSelector("[data-network-mismatch]"); await p.goto(base + "#/extrinsics"); await p.waitForSelector("[data-x-pallet]")
	await pick(p, "Balances", "transfer_keep_alive"); await p.fill("[data-x-field=dest]", ACCT); await p.fill("[data-x-field=value]", "1")
	ok(await p.locator("[data-x-send]").isDisabled() && /different network/.test(await p.locator("[data-x-why]").innerText()), "wrong network: Send is off with the reason")
})
// 3b. W7 CON-X3: a wallet that reports no genesisHash: Send is off
await run({ noGenesis: true }, async (p) => {
	await p.goto(base + "#/accounts"); await p.click("[data-connect]"); await p.waitForSelector("[data-network-mismatch]"); await p.goto(base + "#/extrinsics"); await p.waitForSelector("[data-x-pallet]")
	await pick(p, "Balances", "transfer_keep_alive"); await p.fill("[data-x-field=dest]", ACCT); await p.fill("[data-x-field=value]", "1")
	ok(await p.locator("[data-x-send]").isDisabled() && /didn.t say which network/.test(await p.locator("[data-x-why]").innerText()), "a wallet with no genesisHash: Send is off with the reason")
})
// 3c. W7 CON-X1: SILT reading only for SILT types; alpha amounts are labelled alpha
await run({ calls: ["SubtensorModule.move_stake", "Balances.transfer_keep_alive"] }, async (p) => {
	await p.goto(base + "#/accounts"); await p.click("[data-connect]"); await p.waitForSelector("[data-account-row]"); await p.goto(base + "#/extrinsics"); await p.waitForSelector("[data-x-pallet]")
	await pick(p, "SubtensorModule", "move_stake"); await p.fill("[data-x-field=alpha_amount]", "2000000000")
	ok(await p.locator("[data-x-reading]").count() === 0, "an alpha amount gets no SILT reading")
	ok(/alpha amount/.test(await p.locator("label:has([data-x-field=alpha_amount])").innerText()), "the alpha amount is labelled alpha")
	await pick(p, "Balances", "transfer_keep_alive"); await p.fill("[data-x-field=value]", "2000000000")
	ok(/= 2 SILT/.test(await p.locator("[data-x-reading]").innerText()), "a SILT amount still reads in SILT")
})
// 4. Richer forms from the real metadata: enum, option, list, struct, a call inside a call
await run(null, async (p) => {
	await pick(p, "OrderBook", "place_offer")
	await p.fill("[data-x-field=netuid]", "1"); await p.fill("[data-x-field=amount]", "1000000000"); await p.selectOption("[data-x-field=side]", { label: "Sell" })
	await p.fill("[data-x-field=n]", "3"); await p.fill("[data-x-field=d]", "2")
	await p.waitForSelector("[data-x-args]"); const a = JSON.parse(await p.locator("[data-x-args]").innerText())
	ok(a.side === "Sell" && a.price.n === 3 && a.price.d === 2 && a.stake_to === null, "enum, struct and option build: " + JSON.stringify(a))
	await p.check("[data-x-field='stake_to:set']"); await p.fill("[data-x-field=stake_to]", ACCT); await p.waitForTimeout(200)
	ok(JSON.parse(await p.locator("[data-x-args]").innerText()).stake_to === ACCT, "switching an option on adds its field")
	await pick(p, "Staking", "nominate"); await p.click("[data-x-add=targets]"); await p.fill("[data-x-field='targets 1']", ACCT); await p.waitForTimeout(200)
	ok(JSON.parse(await p.locator("[data-x-args]").innerText()).targets[0] === ACCT, "a list: Add a row, fill it")
})
await b.close(); console.log(bad ? bad + " FAILED" : "all ok"); process.exit(bad ? 1 : 0)
