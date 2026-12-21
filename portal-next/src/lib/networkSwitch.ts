/** The two public Silt sites and where the portal lives on each. The page address decides which one you are on. */
export const SITES = {
	mainnet: { label: "Mainnet", host: "siltapp.io", base: "https://siltapp.io/" },
	testnet: { label: "Testnet", host: "testnet.siltapp.io", base: "https://testnet.siltapp.io/portal-next/" },
} as const
export type SiteKey = keyof typeof SITES

/** Pages that exist on one site only. Choosing the other site lands on its home page instead of "Page not found". */
const ONLY_ON: Record<string, SiteKey> = { "/faucet": "testnet" }

/** The address of the same page on the other site: the same hash path, or the site's home page if that page isn't there. */
export const switchUrl = (to: SiteKey, path: string, search = ""): string => {
	const p = path.replace(/\/+$/, "") || "/"
	const only = ONLY_ON[p]
	if (only && only !== to) return SITES[to].base
	if (p === "/") return SITES[to].base
	return `${SITES[to].base}#${p}${search}`
}

/** Which public site this page is on, from its host. null on a local or unknown host (no switch is offered there). */
export const siteOfHost = (host: string): SiteKey | null =>
	host === "testnet.siltapp.io" ? "testnet" : host === "siltapp.io" || host === "www.siltapp.io" ? "mainnet" : null
