// Fails if the words on any page banner have less than 4.5:1 contrast against the worst pixel behind them, at 1440, 900 and 390 px, dark and light.
// It hides the words, photographs the banner text area, and compares the words' colour with the lightest and darkest pixel there.
// Usage: CHROME=<chrome> node scripts/banner-contrast.mjs [base-url]   (needs a running preview; the mock chain is fine)
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const b = await chromium.launch({ executablePath: process.env.CHROME })
const routes = ["/explorer", "/subnets", "/stake", "/validators", "/portfolio", "/network", "/subnets/2"]
let worst = 99, bad = 0
for (const theme of ["dark", "light"]) for (const w of [1440, 900, 390]) {
	const ctx = await b.newContext({ viewport: { width: w, height: 900 } })
	await ctx.addInitScript((t) => localStorage.setItem("silt-theme", t), theme)
	const p = await ctx.newPage()
	for (const r of routes) {
		await p.goto(base + "#" + r); await p.waitForTimeout(1800)
		const info = await p.evaluate(() => {
			const box = document.querySelector("[data-banner-text]"); if (!box) return null
			const els = [...box.querySelectorAll("*")].filter((e) => !e.closest("[aria-hidden]") && !e.closest("a,button") && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
			const rects = els.map((e) => { const q = e.getBoundingClientRect(); return { x: q.x, y: q.y + scrollY, w: q.width, h: q.height, color: getComputedStyle(e).color } })
			els.forEach((e) => (e.style.color = "transparent"))
			return rects
		})
		if (!info) { console.log("skip", r, w, theme, "(no banner)"); continue }
		for (const q of info) {
			const colour = q.color
			const png = await p.screenshot({ fullPage: true, clip: { x: Math.max(0, q.x), y: q.y, width: Math.min(q.w, w - Math.max(0, q.x)), height: q.h } })
			const res = await p.evaluate(async ([b64, colour]) => {
				const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
				const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
				const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d"); g.drawImage(bmp, 0, 0)
				const d = g.getImageData(0, 0, bmp.width, bmp.height).data
				const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
				const m = colour.match(/[\d.]+/g).map(Number); // rgb or rgba: blend the words over each pixel
				const a = m[3] ?? 1
				let min = 99
				for (let i = 0; i < d.length; i += 4) {
					const bg = [d[i], d[i + 1], d[i + 2]]
					const fg = [0, 1, 2].map((k) => m[k] * a + bg[k] * (1 - a))
					const L1 = lum(...fg), L2 = lum(...bg)
					min = Math.min(min, (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05))
				}
				return min
			}, [png.toString("base64"), colour])
			worst = Math.min(worst, res)
			if (res < 4.5) { bad++; console.log("FAIL", r, w, theme, res.toFixed(2)) }
		}
		await p.reload(); 
	}
	await ctx.close()
}
await b.close()
console.log(bad ? `FAIL: ${bad} banners under 4.5:1 (worst ${worst.toFixed(2)})` : `ok every banner text is at least 4.5:1 (worst ${worst.toFixed(2)})`)
process.exit(bad ? 1 : 0)
