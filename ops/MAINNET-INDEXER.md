# Mainnet market indexer on silt-observer (siltapp.io/market)

What it adds to siltapp.io: the Accounts page, price history, candles, trades and each account's activity. Without it those show "appears when the indexer is running".
It runs on the same machine as the archive observer, over loopback, exactly like the `history` service in `ops/cloud/compose.yaml`.

## What changes on the machine
1. A new local image `siltapp-indexer:reviewed`, built on silt-observer from a `git archive` of the release commit (`ops/indexer.Dockerfile`; the Docker build context is the archive, `--network none`).
2. One new `indexer` service in the observer's compose project (`ops/cloud/compose.yaml`): host network, read-only, all capabilities dropped, 512 MB, listens on `127.0.0.1:8798` only, reads the observer at `http://127.0.0.1:9944`. Its data is a new volume `silt-public-observer-indexer`. The node and `history` containers are not touched.
3. One route in the siltapp.io site block of the Caddyfile, before `file_server`: `handle /market/* { reverse_proxy 127.0.0.1:8798 }`. No CSP change: the pages' policy already says `connect-src 'self' …` and `/market` is the same origin.

## Order (nothing is public until step 6)
1. Back up: the live Caddyfile (sha256 c07e69dd…), the live package `out-20261219b` (SHA256SUMS 6c96a0db…). There is no indexer DB yet (first install), so there is nothing to back up for it.
2. Upload the `git archive` tar and the compose file; check their sha256 against what W7 saw.
3. `docker build --network none -f ops/indexer.Dockerfile -t siltapp-indexer:reviewed .`; record `docker image inspect -f '{{.Id}}'`.
4. `docker compose up -d indexer` (service only). Watch `docker logs`: it must say the node's genesis matches `0xfc46…7ff2` (it refuses to start otherwise) and start indexing from block 1. Check `curl http://127.0.0.1:8798/market/v1/status` until `height` is within a few blocks of `finalized`, and `/market/v1/accounts?page=1` shows a sum equal to `Balances.TotalIssuance`.
5. Add the Caddy route; `caddy validate`, then `caddy reload`. Check `https://siltapp.io/market/v1/status` is 200.
6. Upload the new package as a new release directory (`release-<id>`), keep `release-lv218445` for rollback, switch the `current` link. Check the version, the pages and the console.

## Rollback
- Pages: switch the `current` link back to `release-lv218445`.
- Route: restore the saved Caddyfile and reload. `/market` then returns the site's 404 and the pages say "appears when the indexer is running" only if the old package is current.
- Indexer: `docker compose stop indexer` (the volume stays; the node is untouched).
