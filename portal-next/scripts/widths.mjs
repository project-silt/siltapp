// Every page at widths from 320 to 1920 px, dark and light: no sideways scroll, nothing wider than the screen, no console errors. Mock chain.
import { chromium } from "playwright-core"
const base = process.argv[2] ?? "http://127.0.0.1:4174/"
const WIDTHS = [320, 360, 390, 430, 600, 768, 900, 1024, 1180, 1280, 1440, 1600, 1920]
const ROUTES = ["explorer", "network", "block/412600", "markets", "trade", "trade/1", "trade/1/advanced", "stake", "subnets/1", "subnets/register", "validators", "portfolio", "activity", "nope", "account/hello"]
const b = await chromium.launch({ executablePath: process.env.CHROME })
const bad = [], errs = new Set()
for (const theme of ["dark", "light"]) {
	const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
	await ctx.addInitScript((t) => localStorage.setItem("silt-theme", t), theme)
	const p = await ctx.newPage()
	p.on("pageerror", (e) => errs.add(e.message)); p.on("console", (m) => m.type() === "error" && errs.add(m.text()))
	for (const r of ROUTES) {
		await p.goto(base + "#/" + r); await p.waitForTimeout(1800)
		for (const w of WIDTHS) {
			await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(120)
			const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, off: [...document.querySelectorAll("main *, header *, footer *")].filter((e) => !e.closest(".overflow-x-auto, .ticker, dialog, [role=listbox], .no-scrollbar") && e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== "fixed").slice(0, 2).map((e) => e.tagName + "." + String(e.className).slice(0, 40)) }))
			if (o.sw > o.w + 1) bad.push(`${theme} ${w}px #/${r}: scrolls sideways (${o.sw}px) ${o.off.join(" ")}`)
		}
	}
	await ctx.close()
}
await b.close()
if (errs.size) console.log("console errors:", [...errs].slice(0, 5))
console.log(bad.length ? "FAIL\n" + bad.join("\n") : "ok  no sideways scroll on any page, 320–1920 px, dark and light")
process.exit(bad.length || errs.size ? 1 : 0)
