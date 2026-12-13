/** @type {import('tailwindcss').Config} */
import containerQueries from "@tailwindcss/container-queries"
import animate from "tailwindcss-animate"
import { palettes } from "./src/palette.js"

const v = (n) => `rgb(var(--c-${n}) / <alpha-value>)`

export default {
	darkMode: ["class"],
	content: ["./src/**/*.{ts,tsx}", "!./src/ui/**", "!./src/icons/**"],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: "2rem",
		},
		extend: {
			// Talisman's root font size is 10px, so Tailwind's default rem sizes come out at 62%: set them as for 16px.
			fontSize: {
				xs: ["1.2rem", { lineHeight: "1.6rem" }],
				sm: ["1.3rem", { lineHeight: "1.8rem" }],
				base: ["1.5rem", { lineHeight: "2.2rem" }],
				lg: ["1.7rem", { lineHeight: "2.4rem" }],
				xl: ["2rem", { lineHeight: "2.6rem" }],
				"2xl": ["2.4rem", { lineHeight: "3rem" }],
				"3xl": ["3rem", { lineHeight: "3.6rem" }],
			},
			fontFamily: {
				surtexpanded: ["Bricolage Grotesque", "Figtree", "system-ui", "sans-serif"],
				surt: ["Figtree", "system-ui", "sans-serif"],
				sans: ["Figtree", "system-ui", "sans-serif"],
			},
			// Colours are CSS variables (set from src/palette.js at load, for the chosen theme) so Tailwind's opacity modifiers keep working.
			colors: {
				border: v("border"),
				background: v("background"),
				foreground: v("foreground"),
				primary: { DEFAULT: v("primary"), foreground: v("onPrimary") },
				link: v("link"),
				control: v("borderControl"),
				muted: { foreground: v("mutedForeground") },
				card: { DEFAULT: v("card") },
				up: v("up"),
				down: v("down"),
				warn: v("warn"),
				tooltip: { DEFAULT: v("tooltipBackground"), foreground: v("tooltipForeground") },
				gray: Object.fromEntries(Object.keys(palettes.dark.gray).map((k) => [k, v("gray" + k)])),
			},
			borderRadius: {
				lg: "var(--radius)", // cards: 16px
				md: "1rem", // controls: 10px
				sm: "0.8rem", // small: 8px
			},
			keyframes: {
				"opacity-in": {
					from: { opacity: "0" },
					to: { opacity: "1" },
				},
				"opacity-out": {
					from: { opacity: "1" },
					to: { opacity: "0" },
				},
				"accordion-down": {
					from: { height: "0", opacity: 0 },
					to: { height: "var(--radix-accordion-content-height)", opacity: 1 },
				},
				"accordion-up": {
					from: { height: "var(--radix-accordion-content-height)", opacity: 1 },
					to: { height: "0", opacity: 0 },
				},
			},
			animation: {
				"opacity-in": "opacity-in 0.2s ease-out",
				"opacity-out": "opacity-out 0.2s ease-out",
				"accordion-down": "accordion-down 0.2s ease-out",
				"accordion-up": "accordion-up 0.2s ease-out",
			},
		},
	},
	plugins: [animate, containerQueries],
}
