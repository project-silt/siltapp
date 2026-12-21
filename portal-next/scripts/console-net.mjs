// Shared by the Console browser checks (W7 CON-L4): the ONLY requests Console itself may make are
// its own page, /assets/<hashed js and css>, /favicon.svg, and the websocket to its node.
// Anything else is reported with its initiator. On a local run any other request fails the check; on a hosted run it is
// listed as a note when it comes from software on this Mac (a script the browser received that is not in the served HTML).
const OWN_PATH = /^\/(console\.html|assets\/console-[\w-]+\.(js|css)|favicon\.svg)?$/
export async function watch(ctx, page) {
	const cdp = await ctx.newCDPSession(page); await cdp.send("Network.enable")
	const seen = []
	cdp.on("Network.requestWillBeSent", (e) => seen.push({ url: e.request.url, method: e.request.method, type: e.type, initiator: e.initiator?.type, initiatorUrl: e.initiator?.url ?? e.initiator?.stack?.callFrames?.[0]?.url ?? null }))
	cdp.on("Network.webSocketCreated", (e) => seen.push({ url: e.url, method: "WS", type: "WebSocket", initiator: e.initiator?.type, initiatorUrl: e.initiator?.stack?.callFrames?.[0]?.url ?? null }))
	return seen
}
export function strays(seen, base, node) {
	const origin = new URL(base).origin, local = /^http:\/\/(127\.0\.0\.1|localhost)/.test(origin)
	return seen.filter((r) => {
		if (r.url.startsWith("data:") || r.url.startsWith("blob:")) return false
		if (r.method === "WS") return new URL(r.url).host !== new URL(node).host
		const u = new URL(r.url)
		if (u.origin === origin && OWN_PATH.test(u.pathname) && ["GET", "HEAD"].includes(r.method)) return false
		return true
	}).map((r) => ({ ...r, local }))
}
export const describe = (r) => `${r.method} ${r.type} ${r.url.length > 90 ? r.url.slice(0, 60) + "…(" + r.url.length + " chars)" : r.url} [initiator ${r.initiator}${r.initiatorUrl ? " " + (r.initiatorUrl.length > 60 ? r.initiatorUrl.slice(0, 50) + "…" : r.initiatorUrl) : ""}]`
