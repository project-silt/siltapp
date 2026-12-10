// siltapp + the real Silt Wallet build on a private Silt v2 NPoS dev chain, with a throwaway
// wallet funded from the dev chain's //Alice. Connects, places a resting limit buy, cancels it,
// stakes and nominates (two steps), rejects one request, and checks the chain state.
//
// It uses the wallet repo's rehearsal helpers, so copy it into project-silt/wallet rehearsal/:
//   cd <wallet>/rehearsal && cp <siltapp>/portal/e2e/real-wallet.ts siltapp.ts
//   (npos.sh with PORT=29991 and its own container name)       # dev chain on ws://127.0.0.1:29991
//   python3 <siltapp>/serve.py --port 8796 &
//   CHROMIUM=<Chrome for Testing> EP=ws://127.0.0.1:29991 node siltapp.ts
// Tested Dec 10 with wallet commit 3da06b2: 11/11.
import { mkdirSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { alice, client, devSend } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { stakingAccount, stakingChain } from "./lib/staking.ts"

const EXT = new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-siltapp", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile-w4", import.meta.url).pathname
const NODE = process.env.EP ?? "ws://127.0.0.1:29991"
const PORTAL = (process.env.PORTAL ?? "http://127.0.0.1:8796/portal/") + `?node=${NODE}&era-ms=30000`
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
check("funded 200 SILT from //Alice", (await devSend(alice, transferSilt(address, 200n * G))).ok)

// a subnet with one resting bid from //Alice, so the book has a level
const reg = await devSend(alice, { pallet: "SubtensorModule", name: "register_network", params: { hotkey: alice.ss58Address } })
const added = reg.events.find((e) => e.name === "NetworkAdded")?.fields as unknown[] | Record<string, unknown> | undefined
const netuid = Number(Array.isArray(added) ? added[0] : Object.values(added ?? {})[0])
await devSend(alice, { pallet: "SubtensorModule", name: "start_call", params: { netuid } })
const bid = await devSend(alice, { pallet: "OrderBook", name: "place_offer", params: { netuid, side: "Buy", amount: 5n * G, price: { n: 1, d: 25 }, stake_to: null, from_hotkey: null, on_limit: "Rest" } })
check(`//Alice registered SN${netuid} and rested a bid`, reg.ok && bid.ok, [reg.error, bid.error])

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
await settle(site, /Dev chain · block/)
await site.click("header button.connect")
await site.getByRole("button", { name: "Open Silt Wallet" }).click()
const cw = await walletShowing("Connect a site"); await shot(cw, "wallet-connect")
await cw.getByRole("button", { name: "Connect" }).click()
await site.locator(".wallet .account").waitFor()
check("siltapp connected to Silt Wallet", (await site.locator(".wallet .account").innerText()).includes(address.slice(0, 5)))
check("no wrong-network banner", (await site.locator("#banners").innerText()).trim() === "", await site.locator("#banners").innerText())
await site.locator(".book tr.level").first().waitFor({ timeout: 30_000 })
check("book shows //Alice's bid", true)
await shot(site, "advanced-connected")

// ---- limit buy rests, shows in open orders, then cancel ----
await site.fill('input[aria-label="Price in SILT"]', "0.03")
await site.fill('input[aria-label="Amount"]', "100")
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
await site.fill('input[aria-label="Amount of SILT"]', "50")
await shot(site, "stake-form")
await site.locator("button.wide.primary").click()
await approve(/Stake 50 SILT|Bond/)
await toast(site, "In block")
await approve(/Nominate/)
await site.locator(".toast").filter({ hasText: /Nominat/ }).filter({ hasText: "In block" }).first().waitFor({ timeout: 60_000 }).catch(() => {})
await site.waitForTimeout(3000)
const era = (await stakingChain(client)).activeEra
const me = await stakingAccount(client, address, era)
check("bonded 50 SILT through siltapp", me?.active === 50n * G, me)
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

await site.goto(PORTAL + "#activity"); await site.waitForTimeout(2500); await shot(site, "activity")
check("no page errors", errors.length === 0, errors)
await ctx.close(); client.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`)
process.exit(failed.length ? 1 : 0)
