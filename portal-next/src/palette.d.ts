export const palette: {
	background: string; card: string; link: string; borderControl: string; foreground: string; mutedForeground: string; border: string
	primary: string; onPrimary: string; up: string; down: string; warn: string; neutral: string; concern: string
	split: { owner: string; validators: string; miners: string; burn: string; recycle: string }
	tooltip: { background: string; foreground: string }
	gray: { 50: string; 100: string; 200: string; 300: string; 400: string; 500: string; 600: string; 700: string; 750: string; 800: string; 900: string }
	status: { ok: string; warn: string; error: string }
	surface: string; outlineVariant: string; error: string; errorContainer: string; activeBackground: string; controlBackground: string
}
export const rgb: (hex: string) => string
export const palettes: { dark: typeof palette; light: typeof palette }
export const themeChoice: () => "system" | "light" | "dark"
export const setThemeChoice: (v: "system" | "light" | "dark") => void
export const themeMode: () => "light" | "dark"
export const applyPalette: () => void
export const paletteCss: () => string
export const cv: (name: string, alpha?: number) => string
export const colorNow: (name: string) => string
