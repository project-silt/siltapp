// THE palette. Every colour the portal uses is defined here and nowhere else: the Tailwind theme,
// Talisman's UI theme (ui/theme.tsx), the status colours (App.Theme.tsx) and the charts all read it.
// To change the look, change these values (Lee: colours come later; this is the one place).
export const palette = {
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
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")
