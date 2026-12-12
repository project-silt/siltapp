// THE palette. Every colour the portal uses is defined here and nowhere else: the Tailwind theme,
// Talisman's UI theme (ui/theme.tsx), the status colours (App.Theme.tsx) and the charts all read it.
// To change the look, change these values (Lee: colours come later; this is the one place).
export const palette = {
	// Surfaces and text
	background: "#121212",
	card: "#1b1b1b",
	foreground: "#fafafa",
	mutedForeground: "#a6a6a6",
	border: "#e5e7eb", // Tailwind's default border colour; our own borders use foreground at low opacity
	// Brand: actions and highlights
	primary: "#d5ff5c",
	onPrimary: "#121212",
	// Roles. One colour per meaning: up/gain, down/loss, caution. Links are plain foreground, underlined.
	up: "#21c91d",
	down: "#f34a4a",
	warn: "#f3b14a",
	neutral: "#b9d9ff",
	concern: "#ffcf96",
	// Emission split and other categorical parts, kept clear of the roles above
	split: { owner: "#f3b14a", validators: "#5a8cff", miners: "#b07cff", burn: "#f34a4a", recycle: "#8a8a8a" },
	// Tooltip
	tooltip: { background: "#2f2f2f", foreground: "#fafafa" },
	// Neutral scale (Talisman's)
	gray: { 50: "#fafafa", 100: "#f2f2f2", 200: "#e4e4e4", 300: "#d4d4d4", 400: "#a5a5a5", 500: "#717171", 600: "#5a5a5a", 700: "#3f3f3f", 750: "#2f2f2f", 800: "#262626", 900: "#1b1b1b" },
	// Talisman UI status indicators (toasts, progress, status dots)
	status: { ok: "#38d448", warn: "#f48f45", error: "#d22424" },
	// Talisman UI theme extras
	surface: "#1b1b1b",
	outlineVariant: "#2f2f2f",
	error: "#d22424",
	errorContainer: "#fd48483e",
	activeBackground: "#383838",
	controlBackground: "#262626",
}
/** "#d5ff5c" → "213,255,92" (Talisman's theme wants triplets). */
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")
