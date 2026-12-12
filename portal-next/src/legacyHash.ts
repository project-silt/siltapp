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
