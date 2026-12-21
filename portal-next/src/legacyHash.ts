// The old portal, the wallet and old links use hashes like #account/5…, #tx/0x…, #block/12 and
// #subnet/3. This portal's routes are #/account/…, so they are rewritten before the router reads them.
const ROUTE: Record<string, string> = { subnet: "subnets", portfolio: "portfolio", accounts: "explorer", blocks: "explorer", search: "explorer" }

export function legacyHash(hash: string): string | null {
	if (!hash.startsWith("#") || hash.startsWith("#/") || hash === "#") return null
	const [path = "", query = ""] = hash.slice(1).split("?")
	const [first, ...rest] = path.split("/").filter(Boolean)
	if (!first) return null
	let head = ROUTE[first] ?? first
	// the old portal showed any address read-only on #portfolio/<address>; here that is the account page
	if (first === "portfolio" && rest[0]) head = "account"
	// #subnets/recorded/... and #localnet belong to the localnet demo, not this portal
	return "#/" + [head, ...rest].join("/") + (query ? "?" + query : "")
}

export function applyLegacyHash() {
	const next = legacyHash(location.hash)
	if (next) history.replaceState(history.state, "", location.pathname + location.search + next)
}

/**
 * After launch the mining-era explorer lives under /v1/. Shared v1 links (#explorer/<block hash or height>, #transaction/…)
 * are sent there instead of landing silently on this portal. Strict: only shapes the portal has no meaning for.
 * #explorer on its own, #network, #accounts, #search and #trade stay here (this portal has pages by those names).
 * Active only when V1_EXPLORER_URL points at /v1/ (the launch config); returns the address to go to, or null.
 */
export function v1Redirect(hash: string, v1Url: string, base: string): string | null {
	if (!v1Url.startsWith("../v1/")) return null
	const m = /^#(explorer|transaction)\/([^/?#\s]+)(.*)$/.exec(hash)
	if (!m) return null
	return new URL("../v1/", base).pathname + hash
}
