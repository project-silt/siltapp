# Hosting Silt Console (draft; nothing is deployed)

Silt Console is static files from `portal-next` (`pnpm build:console`, output `dist-console`, entry `console.html`), served only from its own origins:
`console.testnet.siltapp.io` (testnet) and `console.siltapp.io` (mainnet). Never from siltapp.io or testnet.siltapp.io (W7: a Console bug must not run next to the portal and the wallet).

- `Caddyfile.testnet.snippet`, `Caddyfile.mainnet.snippet`: the site blocks. The CSP and security headers are real HTTP headers (W7 CON-H1); the `<meta>` CSP in the page is a backstop.
- `portal-next/scripts/console-headers.mjs URL testnet|mainnet`: checks the live headers; run it after every deploy.
- `portal-next/scripts/console-guard.mjs`: checks the build before it is uploaded.
- Release: copy `dist-console/` to the host's console folder as a new dated directory, check every file's sha256 against a SHA256SUMS made from the build, then switch the root. Keep the previous directory for rollback.

## Testnet steps (needs Lee's OK for each outward step)
1. W7 reviews the block. 2. Lee adds the DNS record (A, `console.testnet` → 157.245.5.251, at Squarespace DNS). 3. W6 adds the block to `deploy/Caddyfile.tmpl` and a read-only mount `/srv/silt/console:/srv/console:ro`; that is a one-time recreate of the `silt-tn-caddy` container (open RPC WebSockets drop for a few seconds), in a quiet window. 4. W6 uploads the build and checks hashes and live headers.
## Mainnet
A separate host decision for later (Caddy on silt-observer, own release directory), with Lee's OK and his loaded key.
