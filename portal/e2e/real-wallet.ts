// siltapp + the real Silt Wallet build (+ the market indexer) on a private Silt v2 NPoS dev chain,
// with a throwaway wallet funded from the dev chain's //Alice. Connects, places a resting limit buy,
// cancels it, stakes then nominates, rejects one request, swaps; with INDEXER set, also checks
// candles, recent trades, 24 h stats and Activity (each transaction once: wallet and indexer
// hashes match).
//
// It uses the wallet repo's rehearsal helpers, so copy it (and dev-trades.ts) into
// project-silt/wallet rehearsal/:
//   cp <siltapp>/portal/e2e/real-wallet.ts siltapp.ts; cp <siltapp>/portal/e2e/dev-trades.ts trades.ts
//   (npos.sh with PORT=29991 and its own container name)       # dev chain on ws://127.0.0.1:29991
//   python3 <siltapp>/serve.py --port 8796 &
//   SILTAPP_INDEX_RPC=http://127.0.0.1:29991 SILTAPP_INDEX_FROM=<recent block> node <siltapp>/indexer/server.mjs &
//   EP=ws://127.0.0.1:29991 ROUNDS=150 node trades.ts &            # NETUID=<n> to reuse a market
//   CHROMIUM=<Chrome for Testing> EP=ws://127.0.0.1:29991 NETUID=<n> INDEXER=http://127.0.0.1:8798 node siltapp.ts
// Dec 10, wallet 3da06b2: 17/17.
//
// On the testnet (E12): FAUCET=<faucet base URL> switches to it. The page uses ?net=testnet (the
// configured testnet), the wallet is funded from the faucet (10 SILT), NETUID is an existing market,
// stake is STAKE SILT (default 5), and SWAP=0 skips the market buy when the book has no asks:
//   CHROMIUM=… EP=wss://<testnet rpc> FAUCET=https://<host>/faucet NETUID=2 INDEXER=1 node siltapp.ts
import { mkdirSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { alice, client, devSend } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { stakingAccount, stakingChain } from "./lib/staking.ts"

const EXT = new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-siltapp", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile-w4", import.meta.url).pathname
const NODE = process.env.EP ?? "ws://127.0.0.1:29991"
const INDEXER = process.env.INDEXER ?? ""
const FAUCET = process.env.FAUCET ?? ""
const STAKE = BigInt(process.env.STAKE ?? (FAUCET ? "5" : "50"))
const SWAP = process.env.SWAP !== "0"
const PORTAL = (process.env.PORTAL ?? "http://127.0.0.1:8796/portal/") +
  (FAUCET ? "?net=testnet" : `?node=${NODE}&era-ms=30000` + (INDEXER ? `&indexer=${INDEXER}` : ""))
const BAR = FAUCET ? /Silt testnet · block/ : /Dev chain · block/
const PASSWORD = "test-wallet-password"
const G = 1_000_000_000n
rmSync(PROFILE, { recursive: true, force: true }); rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true })
let n = 0
const shot = async (p: Page, name: string) => { await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png` }) }
const settle = (p: Page, t: string | RegExp, timeout = 60_000) => p.getByText(t).first().waitFor({ timeout })
const results: [string, boolean][] = []
const check = (name: string, ok: boolean, d: unknown = "") => { results.push([name, ok]); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(d, (_k, v) => typeof v === "bigint" ? v.toString() : v)}`) }

const ctx: BrowserContext = await chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROMIUM, headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1440, height: 1000 },
})
let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker")
const url = (p: string) => `chrome-extension://${new URL(sw.url()).host}/${p}`
const errors: string[] = []
ctx.on("page", (p) => {
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`))
  p.on("console", (m) => { if (m.type() === "error" && p.url().startsWith("http") && !/frame-ancestors/.test(m.text())) errors.push(`console ${m.text()}`) })
})
const onFatal = async (e: unknown) => {
  console.log("FAIL ", String(e).split("\n")[0])
  console.log("pages:", ctx.pages().map((p) => p.url()))
  for (const [i, p] of ctx.pages().entries()) await p.screenshot({ path: `${OUT}/zz-failure-${i}.png` }).catch(() => {})
  process.exit(1)
}
process.on("unhandledRejection", onFatal); process.on("uncaughtException", onFatal)

// ---- throwaway wallet on the dev chain ----
const tab = await ctx.newPage()
for (const p of ctx.pages()) if (p !== tab) await p.close()
await tab.goto(url("onboarding.html"))
await tab.getByRole("button", { name: "Create a new account" }).click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Confirm password").fill(PASSWORD)
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByRole("heading", { name: "Your recovery phrase" }).waitFor()
const words = (await tab.locator("[data-testid=phrase] li").allInnerTexts()).map((t) => t.replace(/^\d+\.\s*/, "").trim())
await tab.getByRole("button", { name: "I wrote them down" }).click()
for (const label of await tab.locator("label span").filter({ hasText: /^Word \d+$/ }).allInnerTexts())
  await tab.getByLabel(label, { exact: true }).fill(words[Number(label.trim().replace(/^Word\s+/i, "")) - 1])
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByLabel("Name").fill("Trader")
await tab.getByRole("button", { name: "Create account" }).click()
await settle(tab, "Your wallet is ready")
await tab.goto(url("dashboard.html#/settings"))
await tab.getByLabel("Chain").selectOption("local")
await tab.getByLabel("Node address").fill(NODE)
await tab.getByRole("button", { name: "Save network" }).click()
await settle(tab, /spec \d+/)
await tab.goto(url("dashboard.html#/receive"))
const address = (await tab.getByTestId("address").innerText()).trim()
if (FAUCET) {
  const res = await fetch(FAUCET.replace(/\/$/, "") + "/v1/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) })
  check("funded from the testnet faucet", res.ok, `${res.status} ${await res.text()}`)
  await tab.waitForTimeout(12_000) // the faucet's transfer lands in a block or two
} else check("funded 200 SILT from //Alice", (await devSend(alice, transferSilt(address, 200n * G))).ok)

// a subnet with one resting bid from //Alice, or an existing market (NETUID) kept busy by trades.ts
let netuid = Number(process.env.NETUID ?? 0)
if (FAUCET && !netuid) throw new Error("NETUID is required on the testnet")
if (!netuid) {
  const reg = await devSend(alice, { pallet: "SubtensorModule", name: "register_network", params: { hotkey: alice.ss58Address } })
  const added = reg.events.find((e) => e.name === "NetworkAdded")?.fields as unknown[] | Record<string, unknown> | undefined
  netuid = Number(Array.isArray(added) ? added[0] : Object.values(added ?? {})[0])
  await devSend(alice, { pallet: "SubtensorModule", name: "start_call", params: { netuid } })
  const bid = await devSend(alice, { pallet: "OrderBook", name: "place_offer", params: { netuid, side: "Buy", amount: 5n * G, price: { n: 1, d: 25 }, stake_to: null, from_hotkey: null, on_limit: "Rest" } })
  check(`//Alice registered SN${netuid} and rested a bid`, reg.ok && bid.ok, [reg.error, bid.error])
}
const ask = FAUCET ? { ok: true, error: "" } : await devSend(alice, { pallet: "OrderBook", name: "place_offer", params: { netuid, side: "Sell", amount: G / 2n, price: { n: 6, d: 100 }, stake_to: null, from_hotkey: alice.ss58Address, on_limit: "Rest" } })
if (!FAUCET) check(`//Alice rested an ask on SN${netuid} for the swap`, ask.ok, ask.error)

// The wallet shows requests in a popup (it may reuse one window). Wait for one whose text matches.
const walletShowing = async (text: string | RegExp, timeout = 30_000) => {
  for (const t = Date.now(); Date.now() - t < timeout; await new Promise((r) => setTimeout(r, 250)))
    for (const p of ctx.pages())
      if (p.url().includes("popup.html") && p.url().includes("dapp") && !p.isClosed())
        if (await p.getByText(text).first().isVisible().catch(() => false)) return p
  throw new Error("no wallet window showing " + text)
}
const approve = async (title: string | RegExp) => {
  const win = await walletShowing(title)
  await shot(win, "wallet-review")
  await win.getByRole("button", { name: "Confirm and sign" }).click()
  await win.getByText("Done. The transaction is in a block.").waitFor({ timeout: 90_000 })
  await shot(win, "wallet-done")
  await win.getByRole("button", { name: "Close" }).click()
}
const toast = (site: Page, t: string | RegExp, timeout = 60_000) => site.locator(".toast").filter({ hasText: t }).first().waitFor({ timeout })

// ---- siltapp connects ----
const site = await ctx.newPage()
await site.goto(PORTAL + `#trade/${netuid}/advanced`)
await settle(site, BAR)
await site.click("header button.connect")
await site.getByRole("button", { name: "Open Silt Wallet" }).click()
const cw = await walletShowing("Connect a site"); await shot(cw, "wallet-connect")
await cw.getByRole("button", { name: "Connect" }).click()
await site.locator(".wallet .account").waitFor()
check("siltapp connected to Silt Wallet", (await site.locator(".wallet .account").innerText()).includes(address.slice(0, 5)))
check("no wrong-network banner", (await site.locator("#banners").innerText()).trim() === "", await site.locator("#banners").innerText())
await site.locator(".book tr.level").first().waitFor({ timeout: 30_000 })
check("book shows bids", true)
await shot(site, "advanced-connected")

// ---- limit buy rests, shows in open orders, then cancel ----
await site.fill('input[aria-label="Price in SILT"]', "0.03")
await site.fill('input[aria-label="Amount"]', "100")
await site.waitForTimeout(1500)
const filled = [await site.inputValue('input[aria-label="Price in SILT"]'), await site.inputValue('input[aria-label="Amount"]'), await site.locator("button.wide.buy").innerText().catch(() => "?")]
check("order form keeps what was typed", filled[0] === "0.03" && filled[1] === "100", filled)
await site.click("button.wide.buy")
await approve(/Place buy order/)
await toast(site, "In block")
await toast(site, /final/i, 90_000).catch(() => {})
await site.locator("section[style*=orders] td button").filter({ hasText: /^Cancel$/ }).first().waitFor({ timeout: 20_000 })
await shot(site, "advanced-order-resting")
check("limit buy rests and shows in Open orders", true)
await site.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()))
await site.locator("section[style*=orders] td button").filter({ hasText: /^Cancel$/ }).first().click()
await approve(/Cancel/)
await toast(site, "In block")
await site.getByText("Open orders (0)").waitFor({ timeout: 20_000 })
check("cancel removes it", true)

// ---- sell into //Alice's bid? needs alpha; instead stake: bond, then nominate ----
await site.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()))
await site.goto(PORTAL + "#stake")
await settle(site, "Validators")
await site.locator('input[type=checkbox]').first().check()
await site.fill('input[aria-label="Amount of SILT"]', String(STAKE))
await shot(site, "stake-form")
await site.locator("button.wide.primary").click()
await approve(new RegExp(`Stake ${STAKE} SILT|Bond`))
await toast(site, "In block")
await approve(/Nominate/)
await site.locator(".toast").filter({ hasText: /Nominat/ }).filter({ hasText: "In block" }).first().waitFor({ timeout: 60_000 }).catch(() => {})
await site.waitForTimeout(3000)
const era = (await stakingChain(client)).activeEra
const me = await stakingAccount(client, address, era)
check(`bonded ${STAKE} SILT through siltapp`, me?.active === STAKE * G, me)
check("nominating through siltapp", (me?.targets?.length ?? 0) === 1, me?.targets)
await shot(site, "stake-done")

// ---- refusal path: reject in the wallet ----
await site.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()))
await site.getByText("Stop nominating").click()
const rw = await walletShowing(/Stop nominating|Chill/)
await shot(rw, "wallet-reject")
await rw.getByRole("button", { name: /^(Reject|Cancel)$/ }).first().click()
await toast(site, "Not sent", 20_000)
check("rejecting in the wallet shows Not sent", true)

// ---- swap: a real market buy through the wallet ----
if (!SWAP) console.log("SKIP  swap (SWAP=0)")
else {
await site.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()))
await site.goto(PORTAL + `#trade/${netuid}`)
await settle(site, "Best price now")
await site.fill('input[aria-label="You pay"]', "0.01")
await site.locator("button.wide.buy").filter({ hasText: /^Buy / }).waitFor({ timeout: 20_000 })
await site.locator("button.wide.buy").click()
await approve(/Buy|buy/)
await toast(site, /Bought/, 60_000)
check("swap bought alpha through siltapp", true)
await shot(site, "swap-done")
}

if (INDEXER) {
  await site.goto(PORTAL + `#trade/${netuid}/advanced`)
  await site.locator(".chart canvas, .chart-host canvas, canvas").first().waitFor({ timeout: 30_000 })
  check("candles drawn from the indexer", (await site.getByText("Candles appear when the indexer is running").count()) === 0)
  await site.waitForTimeout(4000)
  check("recent trades from the indexer", (await site.getByText("Recent trades appear when the indexer is running").count()) === 0)
  await shot(site, "advanced-indexer")
  await site.goto(PORTAL + "#markets"); await site.waitForTimeout(4000)
  const row = await site.locator("tr", { hasText: `SN${netuid}` }).first().innerText()
  check("markets show 24 h volume", /\d/.test(row.split("\t").slice(3).join(" ")), row)
  await shot(site, "markets-indexer")
  // wait for the indexer to pass our swap, then Activity should list each transaction once
  await site.goto(PORTAL + "#activity")
  await site.getByText(SWAP ? "Swap" : "Cancel order", { exact: true }).first().waitFor({ timeout: 60_000 })
  await site.waitForTimeout(3000)
  const rows = await site.locator("tbody tr").allInnerTexts()
  check("activity from the indexer", rows.some((r) => r.startsWith("Limit buy")) && (!SWAP || rows.some((r) => r.startsWith("Swap"))), rows)
  check("no duplicate rows for sent transactions (wallet and indexer hashes match)", !rows.some((r) => r.startsWith("Sent from this page") && /final/.test(r)), rows)
  await shot(site, "activity-indexer")
}
await site.goto(PORTAL + "#activity"); await site.waitForTimeout(2500); await shot(site, "activity")
check("no page errors", errors.length === 0, errors)
await ctx.close(); client.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`)
process.exit(failed.length ? 1 : 0)
