export const palette: {
	background: string; card: string; foreground: string; mutedForeground: string; border: string
	primary: string; onPrimary: string; up: string; down: string; warn: string; neutral: string; concern: string
	split: { owner: string; validators: string; miners: string; burn: string; recycle: string }
	tooltip: { background: string; foreground: string }
	gray: { 50: string; 100: string; 200: string; 300: string; 400: string; 500: string; 600: string; 700: string; 750: string; 800: string; 900: string }
	status: { ok: string; warn: string; error: string }
	surface: string; outlineVariant: string; error: string; errorContainer: string; activeBackground: string; controlBackground: string
}
export const rgb: (hex: string) => string
