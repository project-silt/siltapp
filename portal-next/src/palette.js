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

// The choice (System, Light or Dark) is kept on this device. It is read once at load; changing it reloads the page.
const browser = typeof window !== "undefined"
export const themeChoice = () => { try { const v = browser ? localStorage.getItem("silt-theme") : null; return v === "light" || v === "dark" ? v : "system" } catch { return "system" } }
export const setThemeChoice = (v) => { try { if (v === "system") localStorage.removeItem("silt-theme"); else localStorage.setItem("silt-theme", v) } catch { /* private mode: not kept */ } }
export const themeMode = () => { const c = themeChoice(); return c === "system" ? (browser && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : c }
export const palette = themeMode() === "light" ? light : dark
export const palettes = { dark, light }
/** The colours as CSS variables (r g b triplets), so Tailwind's opacity modifiers work. Runs once at load. */
export const applyPalette = () => {
	const root = document.documentElement
	const set = (n, hex) => root.style.setProperty("--c-" + n, rgb(hex).replace(/,/g, " ")) // "255 165 107": the form Tailwind's rgb(var(--x) / alpha) needs
	for (const k of ["background", "card", "foreground", "mutedForeground", "border", "primary", "link", "borderControl", "onPrimary", "up", "down", "warn"]) set(k, palette[k])
	set("tooltipBackground", palette.tooltip.background); set("tooltipForeground", palette.tooltip.foreground)
	for (const [k, v] of Object.entries(palette.gray)) set("gray" + k, v)
	root.style.colorScheme = themeMode()
	root.dataset.mode = themeMode()
	document.querySelector('meta[name="theme-color"]')?.setAttribute("content", palette.background)
}
