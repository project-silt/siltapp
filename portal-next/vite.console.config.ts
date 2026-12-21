import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Silt Console: its own entry (console.html) and its own output (dist-console), so no chunk is shared with siltapp.io.
// Served only from console.siltapp.io and console.testnet.siltapp.io.
export default defineConfig({
	base: "./",
	publicDir: "console-public",
	build: {
		outDir: "dist-console",
		emptyOutDir: true,
		sourcemap: false,
		target: ["chrome107", "edge107", "firefox104", "safari16"],
		rollupOptions: { input: path.resolve(import.meta.dirname, "console.html") },
	},
	plugins: [react({ jsxImportSource: "react" })],
	esbuild: { jsxImportSource: "react" },
	resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src"), "@silt": path.resolve(import.meta.dirname, "../portal") } },
	server: { fs: { allow: [path.resolve(import.meta.dirname, "..")] } },
})
