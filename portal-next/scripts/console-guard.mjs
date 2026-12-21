// Build guard for Silt Console (W7 C-1 to C-4): run after `pnpm build:console`.
//  - the bundle has no author_* call (the page never submits; sending goes through Silt Wallet)
//  - own entry and output: no file from the portal's dist, and no other origin in the page or scripts
//  - the page's CSP is the agreed one, with no unsafe-inline or eval
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
const dir = path.resolve(import.meta.dirname, "../dist-console")
let bad = 0; const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) bad++ }
const files = []; const walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(path.join(d, f.name)) : files.push(path.join(d, f.name)) }; walk(dir)
const text = files.filter((f) => /\.(js|html|css)$/.test(f)).map((f) => [f, readFileSync(f, "utf8")])
ok(text.length > 0, `${files.length} files in dist-console`)
ok(!text.some(([, t]) => /author_[a-zA-Z]/.test(t)), "no author_* method anywhere in the bundle (C-4)")
ok(!text.some(([, t]) => /signAndSend|signAsync|signPayload|signRaw|keyring/.test(t)), "no polkadot.js-style signing path in the bundle")
// The wallet is reachable from exactly one source file (W7: any change to this list needs W7's review).
const src = []; const walkSrc = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walkSrc(path.join(d, f.name)) : src.push(path.join(d, f.name)) }; walkSrc(path.resolve(import.meta.dirname, "../src/console"))
const touching = src.filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !/\.test\./.test(f) && /injectedWeb3/.test(readFileSync(f, "utf8"))).map((f) => path.relative(path.resolve(import.meta.dirname, ".."), f))
ok(touching.length === 1 && touching[0] === "src/console/wallet.ts", "injectedWeb3 appears in exactly one source file, src/console/wallet.ts: " + touching.join(", "))
ok(!src.some((f) => /\.(ts|tsx)$/.test(f) && /\.silt\.submit|silt\??\.submit/.test(readFileSync(f, "utf8")) && !f.endsWith("wallet.ts")), "silt.submit is called only from wallet.ts")
ok(!text.some(([, t]) => /__SILT_MOCK|mock-wallet|createMockWallet|MockWallet/i.test(t)), "no mock wallet or mock chain code in the deployable bundle")
const html = readFileSync(path.join(dir, "console.html"), "utf8")
const csp = html.match(/Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? ""
const dir_ = (n) => csp.split(";").map((x) => x.trim()).find((x) => x.startsWith(n + " ")) ?? ""
ok(dir_("default-src") === "default-src 'self'", "CSP default-src 'self'")
ok(dir_("script-src") === "script-src 'self' 'wasm-unsafe-eval'", "CSP script-src 'self' 'wasm-unsafe-eval' only")
ok(!/unsafe-inline|unsafe-eval(?!')/.test(csp.replace("wasm-unsafe-eval", "")), "CSP has no unsafe-inline and no unsafe-eval")
ok(/connect-src 'self' wss:\/\/rpc\.siltnetwork\.org wss:\/\/testnet-rpc\.siltnetwork\.org(;|$)/.test(csp), "CSP connect-src only the two Silt nodes")
ok(!/style=/.test(html), "no inline style in the page")
ok(!text.some(([f, t]) => /(?:src|href)=["']https?:\/\//.test(t) && f.endsWith(".html")), "no remote script or link in the page")
const names = files.map((f) => path.basename(f))
ok(!names.some((n) => /^(index|vendor|react|tanstack|motion|emotion)-/.test(n)), "no portal chunk names in the output (its own entry): " + names.join(", "))
console.log(bad ? `${bad} FAILED` : "all ok"); process.exit(bad ? 1 : 0)
