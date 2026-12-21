// Fails if any two header items overlap, or one runs off the screen, at any width from 320 to 1920 px in 10 px steps.
// Usage: CHROME=<chrome> node scripts/header-overlap.mjs [base-url]   (needs a running preview; the mock chain is fine)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
const bad = []
for (const mode of ["dark", "light"]) {
	const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: mode })
	const p = await ctx.newPage()
	await p.goto(base + "#/explorer"); await p.waitForSelector("header [data-header-item=logo]"); await p.waitForTimeout(1500)
	for (let w = 320; w <= 1920; w += 10) {
		await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(60)
		const r = await p.evaluate(() => {
			const els = [...document.querySelectorAll("header a[href], header button, header [data-header-item=pill]")].filter((e) => !e.closest("dialog"))
			const items = els.map((e) => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute("aria-label") || e.textContent || e.dataset.headerItem || "").trim().slice(0, 18), l: r.left, r: r.right, t: r.top, b: r.bottom } }).filter((i) => i.r - i.l > 0 && i.b - i.t > 0)
			const hit = []
			for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
				const a = items[i], c = items[j]
				if (a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5) hit.push(`${a.name} × ${c.name}`)
			}
			for (const i of items) if (i.r > innerWidth + 0.5 || i.l < -0.5) hit.push(`${i.name} off screen`)
			if (document.documentElement.scrollWidth > innerWidth + 1) hit.push("page scrolls sideways")
			return hit
		})
		for (const h of r) bad.push(`${mode} ${w}px: ${h}`)
	}
	await ctx.close()
}
await b.close()
if (bad.length) { console.log("FAIL\n" + bad.join("\n")); process.exit(1) }
console.log("ok  header items never overlap, 320–1920 px, dark and light")
