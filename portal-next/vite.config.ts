import { readFileSync } from "node:fs"
import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import svgr from "vite-plugin-svgr"
import { paletteCss } from "./src/palette.js"
import { NETWORKS } from "../portal/config.mjs"

// A release page may only talk to its own origin and to the configured Silt nodes, indexers and faucet (not any https/wss address).
// Local-node sources stay in dev and in the mock-wallet test build.
const releaseConnectSrc = () => {
	const origins = new Set<string>()
	// The launch build (siltapp.io) lists only the mainnet's origins: SILT_RELEASE_NETWORKS=mainnet. Default: every network (testnet host).
	const only = process.env.SILT_RELEASE_NETWORKS?.split(",").map((x) => x.trim()).filter(Boolean)
	for (const [key, n] of Object.entries(NETWORKS) as [string, any][]) {
		if (only && !only.includes(key)) continue
		for (const u of [n.endpoint, n.indexer, n.faucet?.claim]) { if (u) origins.add(new URL(u).origin.replace(/^https:/, u === n.endpoint ? "wss:" : "https:")) }
	}
	return ["'self'", ...origins].join(" ")
}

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
		{
			name: "release-csp",
			apply: "build",
			transformIndexHtml: (html) => (process.env.VITE_MOCK_WALLET ? html : html.replace(/connect-src [^;]*;/, `connect-src ${releaseConnectSrc()};`)),
		},
		// The colours of both modes as CSS variables, from the one palette file, in the page head.
		{ name: "palette-css", transformIndexHtml: () => [{ tag: "style", children: paletteCss(), injectTo: "head-prepend" }] },
		// The credits page the footer links to: NOTICE, served as plain text from the site itself (the source tree is not on GitHub's main branch yet).
		{ name: "notice", generateBundle() { this.emitFile({ type: "asset", fileName: "NOTICE.txt", source: readFileSync(path.resolve(import.meta.dirname, "NOTICE")) }) }, configureServer(server) { server.middlewares.use("/NOTICE.txt", (_q, r) => { r.setHeader("content-type", "text/plain; charset=utf-8"); r.end(readFileSync(path.resolve(import.meta.dirname, "NOTICE"))) }) } },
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
