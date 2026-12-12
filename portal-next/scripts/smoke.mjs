// Smoke test: every route loads on the mock chain with no console error and no sideways scroll,
// at 390 px (phone) and 1440 px (desktop).
//   pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 4173 &
//   CHROME=/path/to/chrome-headless-shell node scripts/smoke.mjs      (needs playwright-core)
// SMOKE_URL overrides the address (default http://127.0.0.1:4173/); SMOKE_NET=testnet reads the live testnet instead of the mock chain.
import { chromium } from "playwright-core"

const base = process.env.SMOKE_URL ?? "http://127.0.0.1:4173/"
const net = process.env.SMOKE_NET ? `?net=${process.env.SMOKE_NET}` : ""
const ROUTES = ["explorer", "holders", "network", "block/412600", "account/5Fh3pXq9LmMockMainAccountxxxxxxxxxxxxxxxxxxxxxx", "markets", "trade", "trade/1", "trade/1/advanced", "stake", "subnets", "subnets/register", "subnets/1", "validators", "portfolio", "activity"]
const wait = Number(process.env.SMOKE_WAIT ?? 3000)

const browser = await chromium.launch({ executablePath: process.env.CHROME })
let failed = 0
for (const width of [390, 1440]) {
	const page = await browser.newPage({ viewport: { width, height: 900 } })
	for (const route of ROUTES) {
		const problems = []
		const onErr = (m) => m.type() === "error" && problems.push("console: " + m.text().slice(0, 140))
		page.on("console", onErr)
		page.on("pageerror", (e) => problems.push("page error: " + e.message.slice(0, 140)))
		await page.goto(`${base}${net}#/${route}`)
		await page.waitForTimeout(wait)
		const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		if (over > 0) problems.push(`sideways scroll of ${over}px`)
		if (await page.getByText("Something went wrong").count()) problems.push("error screen")
		page.removeListener("console", onErr)
		console.log(`${problems.length ? "FAIL" : "ok  "} ${String(width).padStart(4)} #/${route}${problems.length ? "  " + problems.join("; ") : ""}`)
		failed += problems.length ? 1 : 0
	}
	await page.close()
}
await browser.close()
console.log(failed ? `${failed} failed` : "all routes clean")
process.exit(failed ? 1 : 0)
