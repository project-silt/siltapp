# siltapp portal on testnet.siltapp.io (E12)

Being built: DNS (Lee) and hosting (W6) for the testnet; nothing is served yet. W6 hosts it on
tn-rpc-1 next to the node and the market indexer. siltapp's production droplet is not involved.

## Build

From a clean checkout of `portal-v2`: `ops/build-portal.sh /tmp/siltapp-portal`. Static files only,
no build step. The page chooses its network from the host name: `testnet.siltapp.io` is the testnet
in `portal/config.mjs` (RPC `wss://testnet-rpc.siltnetwork.org/`, genesis `0x7e62…a534`, indexer
`https://testnet.siltapp.io/market`). Any other public host shows "opens with Silt v2" (mainnet
isn't set yet).

## Caddy on tn-rpc-1

- `testnet.siltapp.io`: `/` redirects to `/portal/`; serve the build's files; `/market/*` goes to
  the indexer at 127.0.0.1:8798 exactly as on the RPC host (the indexer's own CORS and cache headers
  pass through; add none). `/faucet/*` goes to the testnet faucet, as on testnet-faucet.siltnetwork.org,
  passing the client's IP (X-Forwarded-For) so the per-IP limit still applies: the portal's
  "Get test SILT" button posts to `/faucet/v1/claim` on its own host. Without the route the button
  falls back to a link to the faucet's page.
- `.mjs` must be served as `text/javascript`.
- Headers for the build's files:
  - `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' wss: https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`
  - `Cache-Control: no-cache` (files aren't content-hashed yet; E11 adds that).
- Silt Wallet's store builds already allow `https://testnet.siltapp.io`.

## Check after deploy

Open `https://testnet.siltapp.io/`: the bar shows "Silt testnet · block …" with finality moving,
Markets lists the subnets with 24 h volume, and Advanced draws candles. Then the run in
`portal/e2e/E12-TESTNET.md` with the wallet from the store build.

The Explorer links point at `/#explorer`, which on this host is the portal again (the explorer is
mainnet-only).
