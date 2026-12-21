// Release CSP check: the release page loads its data from the configured testnet node and indexer, and can reach nothing else.
//   serve a release build (pnpm build) on a local port, then: node scripts/csp-check.mjs http://127.0.0.1:PORT/
import { chromium } from "playwright-core"
const base = process.argv[2]
const b = await chromium.launch({ executablePath: process.env.CHROME })
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
const violations = [], errs = []
p.on("console", (m) => { const t = m.text(); if (/Content Security Policy|Refused to connect/i.test(t)) violations.push(t.slice(0, 160)); else if (m.type() === "error") errs.push(t.slice(0, 120)) })
await p.goto(base + "?net=testnet#/subnets"); await p.waitForTimeout(9000)
const csp = await p.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content")
let bad = 0
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
ok(/connect-src 'self' wss:\/\/testnet-rpc\.siltnetwork\.org https:\/\/testnet\.siltapp\.io;/.test(csp) && !/127\.0\.0\.1|localhost| wss: | https: /.test(csp.replace(/connect-src[^;]*;/, (m) => m)), "connect-src lists only self, the testnet node and the indexer: " + csp.match(/connect-src[^;]*/)[0])
const rows = await p.locator("main table tbody tr").count()
ok(rows > 0, `data loads under the policy (${rows} subnet rows from the testnet)`)
ok(violations.length === 0, "no CSP violations while loading" + (violations.length ? ": " + violations[0] : ""))
const blocked = await p.evaluate(() => fetch("https://example.com/").then(() => "reached", (e) => "blocked: " + e.message))
const ws = await p.evaluate(() => new Promise((r) => { try { const s = new WebSocket("wss://example.com/"); s.onerror = () => r("blocked"); s.onopen = () => r("reached") } catch { r("blocked") } }))
ok(String(blocked).startsWith("blocked") && ws === "blocked", `another https host and another wss host are refused (${blocked.slice(0, 20)}, ${ws})`)
await b.close()
process.exit(bad ? 1 : 0)
