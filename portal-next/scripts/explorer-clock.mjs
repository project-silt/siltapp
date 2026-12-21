// Watch the Explorer for a while: layout shifts (the old page: ~0.1 a minute), whether any block's age ever goes down, and the Confirmed note.
//   node scripts/explorer-clock.mjs https://testnet.siltapp.io/portal-next/#/explorer 60      (needs CHROME)
import { chromium } from "playwright-core"
const url = process.argv[2], secs = Number(process.argv[3] ?? 60), width = Number(process.argv[4] ?? 1280)
const b = await chromium.launch({ executablePath: process.env.CHROME })
const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage()
await p.addInitScript(() => {
	window.__cls = 0; window.__shifts = []
	new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push([Math.round(e.startTime), +e.value.toFixed(4), (e.sources || []).map((s) => s.node?.nodeName + "." + (s.node?.className || "").toString().slice(0, 30)).join(",")]) } }).observe({ type: "layout-shift", buffered: true })
	window.__ages = {} // height -> [age seconds...] in time order
	window.__confirmed = []
	const grab = () => {
		for (const tr of document.querySelectorAll("table tbody tr")) {
			const tds = tr.querySelectorAll("td"); if (tds.length < 2) continue
			const h = tds[0].innerText.trim(), a = tds[1].innerText.trim(); const m = a.match(/^(\d+) (s|m|h) ago$/); if (!/^#?[\d,]+$/.test(h) || !m) continue
			const s = Number(m[1]) * (m[2] === "s" ? 1 : m[2] === "m" ? 60 : 3600); const arr = (window.__ages[h] ??= []); if (arr[arr.length - 1] !== s) arr.push(s)
		}
		for (const dt of document.querySelectorAll("dt")) if (/Confirmed/.test(dt.innerText)) { const t = dt.parentElement.innerText.replace(/\s+/g, " ").slice(0, 120); if (window.__confirmed[window.__confirmed.length - 1]?.[1] !== t) window.__confirmed.push([Math.round(performance.now() / 1000), t]) }
	}
	setInterval(grab, 50)
})
await p.goto(url); await p.waitForTimeout(8000)
await p.evaluate(() => { window.__cls = 0; window.__shifts = []; window.__ages = {}; window.__confirmed = [] })
await p.waitForTimeout(secs * 1000)
const r = await p.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts, ages: window.__ages, confirmed: window.__confirmed }))
let downs = 0; const bad = []
for (const [h, arr] of Object.entries(r.ages)) for (let i = 1; i < arr.length; i++) if (arr[i] < arr[i - 1]) { downs++; if (bad.length < 4) bad.push(`${h}: ${arr.join(",")}`) }
console.log("layout shift total:", r.cls.toFixed(4), "in", r.shifts.length, "shifts", r.shifts.filter((s) => s[1] > 0).slice(0, 4).map((s) => JSON.stringify(s)).join(" "))
console.log("blocks seen:", Object.keys(r.ages).length, "| age decreases:", downs, bad.join(" | "))
console.log("Confirmed over time (one line per change, every ~5th shown):")
for (const [i, [t, x]] of r.confirmed.entries()) if (i % 5 === 0 || i === r.confirmed.length - 1) console.log("  t=" + t + "s", x)
await b.close(); process.exit(downs || r.cls > 0.01 ? 1 : 0)
