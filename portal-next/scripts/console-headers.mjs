// Checks the headers a hosted Silt Console really sends (W7 CON-H1). Run against a served page:
//   node scripts/console-headers.mjs https://console.testnet.siltapp.io/ testnet     (or: https://console.siltapp.io/ mainnet)
const [url, net] = [process.argv[2], process.argv[3]]
if (!url || !["testnet", "mainnet"].includes(net)) { console.error("usage: console-headers.mjs URL testnet|mainnet"); process.exit(2) }
const node = net === "mainnet" ? "wss://rpc.siltnetwork.org" : "wss://testnet-rpc.siltnetwork.org"
let bad = 0; const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const r = await fetch(url, { redirect: "manual" }), h = (k) => r.headers.get(k) ?? ""
ok(r.status === 200, "200 from " + url + " (got " + r.status + ")")
const csp = h("content-security-policy"), d = (n) => csp.split(";").map((x) => x.trim()).find((x) => x.startsWith(n + " ")) ?? ""
ok(d("default-src") === "default-src 'self'", "CSP default-src 'self'")
ok(d("script-src") === "script-src 'self' 'wasm-unsafe-eval'", "CSP script-src 'self' 'wasm-unsafe-eval'")
ok(d("connect-src") === `connect-src 'self' ${node}`, "CSP connect-src only this site's own node: " + d("connect-src"))
ok(d("frame-ancestors") === "frame-ancestors 'none'", "CSP frame-ancestors 'none'")
ok(!/unsafe-inline|unsafe-eval/.test(csp.replace("wasm-unsafe-eval", "")), "no unsafe-inline, no unsafe-eval")
ok(h("x-frame-options").toUpperCase() === "DENY", "X-Frame-Options DENY")
ok(h("x-content-type-options").toLowerCase() === "nosniff", "X-Content-Type-Options nosniff")
ok(h("referrer-policy") === "no-referrer", "Referrer-Policy no-referrer")
ok(/max-age=\d{7,}/.test(h("strict-transport-security")), "HSTS is set (max-age of at least a year is expected): " + h("strict-transport-security"))
ok(!h("server"), "no Server header")
const nope = await fetch(new URL("/nope", url), { redirect: "manual" })
ok(nope.status === 404, "an unknown path is a 404 (got " + nope.status + ")")
ok((nope.headers.get("content-security-policy") ?? "") === csp && csp !== "", "the 404 carries the same CSP")
ok((nope.headers.get("x-frame-options") ?? "").toUpperCase() === "DENY", "the 404 carries X-Frame-Options DENY")
ok(/max-age=\d{7,}/.test(nope.headers.get("strict-transport-security") ?? ""), "the 404 carries HSTS")
const post = await fetch(url, { method: "POST", redirect: "manual" }); ok(post.status === 405, "POST is refused (405), got " + post.status)
const html = await r.text(); const asset = html.match(/src="\.\/(assets\/[^"]+\.js)"/)?.[1]
if (asset) { const a = await fetch(new URL(asset, url)); ok(a.status === 200 && /javascript/.test(a.headers.get("content-type") ?? ""), "script served as JavaScript: " + a.headers.get("content-type")); ok(/immutable/.test(a.headers.get("cache-control") ?? ""), "hashed asset is cached long") }
ok(/no-cache/.test(h("cache-control")), "the page itself is not cached: " + h("cache-control"))
const other = await fetch(new URL(url).origin + "/../etc/passwd", { redirect: "manual" }).catch(() => null); ok(!other || other.status !== 200, "path tricks don't serve anything")
console.log(bad ? `${bad} FAILED` : "all ok"); process.exit(bad ? 1 : 0)
