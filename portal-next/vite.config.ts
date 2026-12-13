import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import svgr from "vite-plugin-svgr"
import { paletteCss } from "./src/palette.js"

// Built locally into dist/ and uploaded as static files, like the current portal. Served under
// /portal-next/ on the testnet host, so assets use relative paths.
export default defineConfig({
	base: "./",
	build: {
		sourcemap: false,
		target: ["chrome107", "edge107", "firefox104", "safari16"],
		rollupOptions: {
			output: {
				// Libraries change rarely: kept in their own files they stay in the browser's cache across releases.
				manualChunks(id) {
					if (!id.includes("node_modules")) return undefined
					if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react"
					if (id.includes("@tanstack")) return "tanstack"
					if (id.includes("/motion") || id.includes("framer-motion") || id.includes("motion-dom") || id.includes("motion-utils")) return "motion"
					if (id.includes("@emotion")) return "emotion"
					return "vendor"
				},
			},
		},
	},
	plugins: [
		// The colours of both modes as CSS variables, from the one palette file, in the page head.
		{ name: "palette-css", transformIndexHtml: () => [{ tag: "style", children: paletteCss(), injectTo: "head-prepend" }] },
		react({ jsxImportSource: "@emotion/react", babel: { plugins: ["@emotion/babel-plugin"] } }),
		svgr(),
	],
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
			// Silt's chain and indexer code (plain ES modules), shared with the current portal.
			"@silt": path.resolve(import.meta.dirname, "../portal"),
		},
	},
	server: { fs: { allow: [".."] } },
})
