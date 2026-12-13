// node scripts/load-time.mjs <url> [runs]: how long a page takes to show its first content, and how many requests it makes.
import { chromium } from "playwright-core"
const url = process.argv[2], runs = Number(process.argv[3] ?? 3)
const b = await chromium.launch({ executablePath: process.env.CHROME })
const out = []
for (const [label, route] of [["Explorer", "#/explorer"], ["Markets", "#/markets"], ["Stake", "#/stake"]]) {
	for (const cold of [true, false]) {
		const t = []; let reqs = 0, markets = 0, bytes = 0
		for (let i = 0; i < runs; i++) {
			const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
			const p = await ctx.newPage()
			if (!cold) { await p.goto(url + route); await p.waitForLoadState("networkidle"); await p.goto("about:blank") }
			let r = 0, m = 0, by = 0
			p.on("request", (q) => { r++; if (q.url().includes("/v1/markets")) m++ })
			p.on("response", async (x) => { try { by += (await x.body()).length } catch {} })
			const t0 = Date.now()
			await p.goto(url + route)
			await p.waitForSelector("h1", { timeout: 20000 })
			await p.waitForLoadState("networkidle").catch(() => {})
			t.push(Date.now() - t0); reqs = r; markets = m; bytes = by
			await ctx.close()
		}
		t.sort((a, b) => a - b)
		out.push(`${label.padEnd(9)} ${cold ? "first visit " : "repeat visit"}  median ${t[Math.floor(t.length / 2)]} ms   requests ${reqs}   /v1/markets ${markets}   ${(bytes / 1024).toFixed(0)} kB`)
	}
}
console.log(out.join("\n")); await b.close()
