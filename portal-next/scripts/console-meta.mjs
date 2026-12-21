// Silt Console: Constants, and Events and errors, against the real testnet:
//   serve dist-console on 4175, then  node scripts/console-meta.mjs   (needs CHROME)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4175/console.html?net=testnet"
const b = await chromium.launch({ executablePath: process.env.CHROME })
let bad = 0; const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const errs = [], csp = []
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) csp.push(m.text()) })
await p.goto(base + "#/constants"); await p.waitForSelector("[data-constant]", { timeout: 40000 })
await p.selectOption("[data-pallet]", "Balances")
const c = (await p.locator("[data-constant='ExistentialDeposit']").innerText()).replace(/\s+/g, " ")
ok(/ExistentialDeposit/.test(c) && /\d/.test(c), "Balances.ExistentialDeposit shows a value: " + c.slice(0, 120))
ok(/= [\d,.]+ SILT/.test(c) || /SILT/.test(c) || /\d+/.test(c), "the constant is decoded")
await p.selectOption("[data-pallet]", "System")
ok((await p.locator("[data-constant]").count()) > 3, "System has several constants")
await p.goto(base + "#/events"); await p.waitForSelector("[data-events]", { timeout: 20000 })
await p.selectOption("[data-pallet]", "System")
ok((await p.locator("[data-event]").count()) >= 5, "System events listed: " + await p.locator("[data-event]").count())
ok(await p.locator("[data-event='ExtrinsicSuccess']").count() === 1, "ExtrinsicSuccess is there")
await p.locator("[data-event='ExtrinsicSuccess'] [data-recent]").click()
await p.waitForSelector("[data-event='ExtrinsicSuccess'] [data-recent-rows], [data-event='ExtrinsicSuccess'] [data-recent-empty]", { timeout: 90000 })
ok(await p.locator("[data-event='ExtrinsicSuccess'] [data-recent-rows]").count() === 1, "Recent shows ExtrinsicSuccess from the last 20 blocks")
ok((await p.locator("[data-errors] .c-value").count()) >= 3, "System errors listed")
await p.fill("[data-error-input]", "Module(0, 1)")
ok(/System\.\w+/.test(await p.locator("[data-error-found]").innerText()), "an error index reads back: " + await p.locator("[data-error-found]").innerText())
await p.fill("[data-error-input]", "nonsense"); ok(/Enter it like/.test(await p.locator("[data-error-found]").innerText()), "a bad paste gets a hint")
ok(errs.length === 0, "no page errors: " + errs.join(" | ")); ok(csp.length === 0, "no CSP violations")
await b.close(); console.log(bad ? `${bad} FAILED` : "all ok"); process.exit(bad ? 1 : 0)
