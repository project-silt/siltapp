import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import svgr from "vite-plugin-svgr"

// Built locally into dist/ and uploaded as static files, like the current portal. Served under
// /portal-next/ on the testnet host, so assets use relative paths.
export default defineConfig({
	base: "./",
	build: { sourcemap: false, target: ["chrome107", "edge107", "firefox104", "safari16"] },
	plugins: [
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
