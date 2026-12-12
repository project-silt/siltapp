/** @type {import('tailwindcss').Config} */
import containerQueries from "@tailwindcss/container-queries"
import animate from "tailwindcss-animate"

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
				surtexpanded: ["Inter Variable", "system-ui", "sans-serif"],
				surt: ["Inter Variable", "system-ui", "sans-serif"],
			},
			colors: {
				border: "hsl(var(--border))",
				input: "hsl(var(--input))",
				ring: "hsl(var(--ring))",
				background: "hsl(var(--background))",
				foreground: "hsl(var(--foreground))",
				primary: {
					DEFAULT: "hsl(var(--primary))",
					foreground: "hsl(var(--primary-foreground))",
				},
				secondary: {
					DEFAULT: "hsl(var(--secondary))",
					foreground: "hsl(var(--secondary-foreground))",
				},
				destructive: {
					DEFAULT: "hsl(var(--destructive))",
					foreground: "hsl(var(--destructive-foreground))",
				},
				muted: {
					DEFAULT: "hsl(var(--muted))",
					foreground: "hsl(var(--muted-foreground))",
				},
				accent: {
					DEFAULT: "hsl(var(--accent))",
					foreground: "hsl(var(--accent-foreground))",
				},
				popover: {
					DEFAULT: "hsl(var(--popover))",
					foreground: "hsl(var(--popover-foreground))",
				},
				card: {
					DEFAULT: "hsl(var(--card))",
					foreground: "hsl(var(--card-foreground))",
				},
				gray: {
					50: "#fafafa",
					100: "#f2f2f2f",
					200: "#e4e4e4",
					300: "#d4d4d4",
					400: "#a5a5a5",
					500: "#717171",
					600: "#5a5a5a",
					700: "#3f3f3f",
					750: "#2f2f2f",
					800: "#262626",
					900: "#1b1b1b",
				},
			},
			borderRadius: {
				lg: "var(--radius)",
				md: "calc(var(--radius) - 2px)",
				sm: "calc(var(--radius) - 4px)",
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
