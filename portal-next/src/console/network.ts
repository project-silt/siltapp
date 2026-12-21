// Which Silt network a Console page is on: decided by the host it is served from, never by a URL parameter on a public host.
// On a local host only `?net=mainnet` or `?net=testnet` picks one (no endpoint parameter, no stored endpoint).
import { NETWORKS } from "@silt/config.mjs"

export type ConsoleNet = { key: "mainnet" | "testnet"; label: string; endpoint: string; genesis: string; other: { key: "mainnet" | "testnet"; url: string } }

const HOSTS: Record<string, "mainnet" | "testnet"> = { "console.siltapp.io": "mainnet", "console.testnet.siltapp.io": "testnet" }
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/
const SITE = { mainnet: "https://console.siltapp.io/", testnet: "https://console.testnet.siltapp.io/" } as const

export function consoleNetwork(loc: { hostname: string; search: string }): ConsoleNet | null {
	let key: "mainnet" | "testnet" | undefined = HOSTS[loc.hostname]
	if (!key && LOCAL.test(loc.hostname)) { const q = new URLSearchParams(loc.search).get("net"); key = q === "mainnet" || q === "testnet" ? q : "testnet" }
	if (!key) return null
	const n = (NETWORKS as any)[key]
	if (!n?.endpoint || !/^0x[0-9a-f]{64}$/.test(n.genesis ?? "")) return null
	const other = key === "mainnet" ? "testnet" : "mainnet"
	return { key, label: key === "mainnet" ? "Mainnet" : "Testnet", endpoint: n.endpoint, genesis: n.genesis, other: { key: other, url: SITE[other] } }
}
