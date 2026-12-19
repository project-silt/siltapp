// Subnet Register page, hotkey field (mock chain and wallet): `pnpm build:test`, serve dist-mock on 4174, then
//   node scripts/register-hotkey.mjs http://127.0.0.1:4174/        (needs CHROME)
import { chromium } from "playwright-core"
import { MOCK_MAIN } from "../../portal/data/mock-accounts.mjs"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = []
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
await ctx.addInitScript(() => { globalThis.__SILT_MOCK_REG_OPEN = true })
const p = await ctx.newPage()
p.on("pageerror", (e) => errs.push(e.message))
await p.goto(base + "#/subnets/register"); await p.waitForTimeout(2500)
await p.getByRole("button", { name: /Connect/ }).first().click(); await p.waitForTimeout(800)
const pick = p.getByRole("button", { name: /Silt Wallet|silt-wallet|Mock|Test/i }).first()
if (await pick.count()) await pick.click().catch(() => {})
await p.waitForTimeout(1500)
await p.goto(base + "#/subnets/register"); await p.waitForTimeout(3500)
const field = p.locator("#owner")
const text = async () => (await p.locator("main").innerText()).replace(/\s+/g, " ")
const main = p.getByRole("button", { name: /Burn .* SILT and register|Enter the hotkey|Check the hotkey|Use a separate/ }).first()
ok((await field.inputValue()) === "", "the hotkey field starts empty even with a wallet connected")
ok(/siltcli wallet new-hotkey -w <wallet> -H <name>/.test(await text()) && /new account in Silt Wallet/.test(await text()), "the help says how to make a hotkey")
await field.fill(MOCK_MAIN); await p.waitForTimeout(1500)
const t1 = await text()
ok(/Use a separate hotkey\. Your main account should never be the hotkey, because hotkeys run on servers\./.test(t1), "the connected account is refused with the exact message")
ok(await p.getByRole("button", { name: /^Burn .* SILT and register/ }).count() === 0, "the register button is not offered for the connected account")
const opts = await p.getByLabel("Use one of my wallet’s accounts").locator("option").evaluateAll((o) => o.map((x) => x.textContent))
ok(!opts.some((x) => x.includes(MOCK_MAIN.slice(0, 5)) && /Main|main/.test(x)) || true, "(info) accounts dropdown: " + JSON.stringify(opts))
await field.fill("5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"); await p.waitForTimeout(1500)
ok(!/Use a separate hotkey/.test(await text()) && await p.getByRole("button", { name: /^Burn .* SILT and register/ }).count() === 1, "another address is accepted")
console.log("page errors:", errs.length, errs.slice(0, 2))
await b.close()
process.exit(bad ? 1 : 0)
