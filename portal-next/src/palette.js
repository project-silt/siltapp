// THE palette. Every colour the portal uses is defined here and nowhere else: the Tailwind theme,
// Talisman's UI theme (ui/theme.tsx), the status colours (App.Theme.tsx) and the charts all read it.
// To change the look, change these values (Lee: colours come later; this is the one place).
const dark = {
	"background": "#151233",
	"card": "#201C47",
	"foreground": "#F6F2FF",
	"mutedForeground": "#B9B1DC",
	"border": "#3D3775",
	"primary": "#FFB27A",
	"link": "#FFB27A",
	"borderControl": "#7873A1",
	"onPrimary": "#2A1206",
	"up": "#6AFBEF",
	"down": "#FB6A6A",
	"warn": "#FFD66B",
	"neutral": "#D9548A",
	"concern": "#FFD66B",
	"split": {
		"owner": "#FFD66B",
		"validators": "#6FA8FF",
		"miners": "#C79BFF",
		"burn": "#FB6A6A",
		"recycle": "#9A97AD"
	},
	"tooltip": {
		"background": "#2A255A",
		"foreground": "#F6F2FF"
	},
	"gray": {
		"50": "#F6F2FF",
		"100": "#EDE9F7",
		"200": "#E0DCEB",
		"300": "#D0CCDC",
		"400": "#AAA6BA",
		"500": "#7A778F",
		"600": "#64607A",
		"700": "#4B4864",
		"750": "#3E3A58",
		"800": "#353150",
		"900": "#252241"
	},
	"status": {
		"ok": "#6AFBEF",
		"warn": "#FFD66B",
		"error": "#FB6A6A"
	},
	"surface": "#201C47",
	"outlineVariant": "#3D3775",
	"error": "#FB6A6A",
	"errorContainer": "#FB6A6A3E",
	"activeBackground": "#2A255A",
	"controlBackground": "#2A255A"
}
/** "#d5ff5c" → "213,255,92" (Talisman's theme wants triplets). */
export function rgb(hex) { return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",") }

// Estuary light values (design/tokens): primary is a fill with dark text; link (#99390A) is for text only.
const light = {
	...dark,
	"background": "#FAF7FF",
	"card": "#FFFFFF",
	"foreground": "#1E1743",
	"mutedForeground": "#574F7E",
	"border": "#DCD2F0",
	"primary": "#FFA56B",
	"link": "#99390A",
	"borderControl": "#8C83A7",
	"onPrimary": "#2A1206",
	"up": "#03776E",
	"down": "#D10505",
	"warn": "#825400",
	"neutral": "#B03A72",
	"concern": "#825400",
	"split": { "owner": "#825400", "validators": "#2F5FB8", "miners": "#6B3FB0", "burn": "#D10505", "recycle": "#6B6880" },
	"tooltip": { "background": "#1E1743", "foreground": "#FAF7FF" },
	"gray": { "50": "#252241", "100": "#353150", "200": "#4B4864", "300": "#64607A", "400": "#7A778F", "500": "#AAA6BA", "600": "#C9C5D8", "700": "#D0CCDC", "750": "#E0DCEB", "800": "#EDE9F7", "900": "#F6F2FF" },
	"status": { "ok": "#03776E", "warn": "#825400", "error": "#D10505" },
	"surface": "#FFFFFF",
	"outlineVariant": "#DCD2F0",
	"error": "#D10505",
	"errorContainer": "#D105053E",
	"activeBackground": "#F1EBFC",
	"controlBackground": "#F1EBFC",
}

// The choice (System, Light or Dark) is kept on this device. The mode is one attribute on <html> (data-mode), set by
// public/theme-init.js before the first paint and by setThemeChoice() afterwards; every colour is a CSS variable keyed on it,
// so a change needs no reload. Things that need real colour values (charts) listen for the "silt-theme" event.
const browser = typeof window !== "undefined"
export const themeChoice = () => { try { const v = browser ? localStorage.getItem("silt-theme") : null; return v === "light" || v === "dark" ? v : "system" } catch { return "system" } }
const systemMode = () => (browser && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
const chosenMode = () => { const c = themeChoice(); return c === "system" ? systemMode() : c }
export const themeMode = () => (browser && document.documentElement.dataset.mode) || chosenMode()
/** The colours of the mode now showing (a live view: reading it after a switch gives the new colours). */
export const palette = new Proxy({}, { get: (_, k) => (themeMode() === "light" ? light : dark)[k] })
export const palettes = { dark, light }

const flat = (o, prefix = "") => Object.entries(o).flatMap(([k, v]) => {
	const name = prefix ? prefix + k[0].toUpperCase() + k.slice(1) : k
	return typeof v === "string" ? (v.length === 7 ? [[name, v]] : []) : flat(v, name)
})
/** Every colour as a CSS variable (r g b triplet, so Tailwind's opacity modifiers work): --c-up, --c-splitOwner, --c-gray600 … */
const vars = (set) => flat(set).map(([n, hex]) => `--c-${n}:${rgb(hex).replace(/,/g, " ")}`).join(";")
export const paletteCss = () => `:root,html[data-mode="dark"]{${vars(dark)};color-scheme:dark}html[data-mode="light"]{${vars(light)};color-scheme:light}`
/** A colour as a CSS value, e.g. cv("up") or cv("up", 0.4). Works in style props and SVG, and follows the mode. */
export const cv = (name, alpha) => `rgb(var(--c-${name})${alpha === undefined ? "" : " / " + alpha})`
/** The colour as a real value now (for canvas charts that cannot read CSS variables). */
export const colorNow = (name) => { const t = getComputedStyle(document.documentElement).getPropertyValue("--c-" + name).trim().split(/\s+/); return t.length === 3 ? `rgb(${t.join(",")})` : "#888" }

const apply = () => {
	const root = document.documentElement
	const mode = chosenMode()
	if (root.dataset.mode === mode) return false
	root.dataset.mode = mode
	root.style.colorScheme = mode
	document.querySelector('meta[name="theme-color"]')?.setAttribute("content", (mode === "light" ? light : dark).background)
	window.dispatchEvent(new Event("silt-theme"))
	return true
}
/** Changes the theme as one cross-fade of the whole page (the same View Transition siltnetwork.org uses: the old look fades away over the new one). No fade when motion is reduced, the tab is hidden or the browser lacks View Transitions. */
let fading
const fade = (change) => {
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
	fading?.skipTransition?.()
	if (!document.startViewTransition || reduced || document.hidden) return change()
	document.documentElement.classList.add("theme-fading")
	const t = document.startViewTransition(change)
	fading = t
	t.finished.catch(() => {}).then(() => { if (fading === t) { fading = undefined; document.documentElement.classList.remove("theme-fading") } })
}
export const setThemeChoice = (v) => {
	try { if (v === "system") localStorage.removeItem("silt-theme"); else localStorage.setItem("silt-theme", v) } catch { /* private mode: not kept */ }
	fade(() => {
		apply()
		window.dispatchEvent(new Event("silt-theme")) // the choice may have changed with the mode the same (System → Dark on a dark device)
	})
}
/** Sets the mode if the early script has not, and makes "System" follow the device live. */
export const applyPalette = () => {
	apply()
	matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { if (themeChoice() === "system") fade(apply) })
}
