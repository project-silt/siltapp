# Mainnet market indexer on silt-observer (siltapp.io/market)

What it adds to siltapp.io: the Accounts page, price history, candles, trades and each account's activity. Without it those show "appears when the indexer is running".
It runs on the same machine as the Silt v2 mainnet node (boot1, RPC on 127.0.0.1:9945), over loopback, as its own compose project (`ops/cloud/indexer.compose.yaml`). It is not part of the observer project (silt-public-observer): that project's node on :9944 is the first chain's (v1).

## What changes on the machine
1. A new local image `siltapp-indexer:reviewed`, built on silt-observer from a `git archive` of the release commit (`ops/indexer.Dockerfile`; the Docker build context is the archive, `--network none`).
2. One new compose project `silt-mainnet-indexer` (`ops/cloud/indexer.compose.yaml`): host network, read-only, all capabilities dropped, 512 MB, listens on `172.19.0.1:8798` only (the gateway of siltapp.io's Docker network: its Caddy is a container and cannot reach the host's 127.0.0.1; this address is not reachable from outside the machine), reads the v2 node at `http://127.0.0.1:9945`. Its data is a new volume `silt-mainnet-indexer-data`. No existing container (boot1, the v1 node, `history`) is touched.
3. One route in the siltapp.io site block of the Caddyfile, before `file_server`: `handle /market/* { reverse_proxy 172.19.0.1:8798 }`. No CSP change: the pages' policy already says `connect-src 'self' …` and `/market` is the same origin.

## Order (nothing is public until step 6)
0. (Done Dec 20: boot1 is NOT archive, `--state-pruning 4096`, head 8906. See the decision below.) Read-only check first: `docker inspect` of boot1 (its args). It must show `--state-pruning archive` and `--blocks-pruning archive`, because the indexer starts at block 1. If it is not archive, STOP and report: do not start the indexer from the finalized head instead without saying so. Also confirm `:9945` answers `chain_getBlockHash(0)` = `0xfc46…7ff2`.
1. Back up: the live Caddyfile (sha256 c07e69dd…), the live package `out-20261219b` (SHA256SUMS 6c96a0db…). There is no indexer DB yet (first install), so there is nothing to back up for it.
2. Upload the `git archive` tar and the compose file; check their sha256 against what W7 saw.
3. `docker build --network none -f ops/indexer.Dockerfile -t siltapp-indexer:reviewed .`; record `docker image inspect -f '{{.Id}}'`.
4. `docker compose up -d indexer` (service only). Watch `docker logs`: it must say the node's genesis matches `0xfc46…7ff2` (it refuses to start otherwise) and start indexing from block 1. Check `curl http://127.0.0.1:8798/market/v1/status` until `height` is within a few blocks of `finalized`, and `/market/v1/accounts?page=1` shows a sum equal to `Balances.TotalIssuance`.
5. Add the Caddy route; `caddy validate`, then `caddy reload`. Check `https://siltapp.io/market/v1/status` is 200.
6. Upload the new package as a new release directory (`release-<id>`), keep `release-lv218445` for rollback, switch the `current` link. Check the version, the pages and the console.

## Rollback
- Pages: switch the `current` link back to `release-lv218445`.
- Route: restore the saved Caddyfile and reload. `/market` then returns the site's 404 and the pages say "appears when the indexer is running" only if the old package is current.
- Indexer: `docker compose -p silt-mainnet-indexer stop` (the volume stays; no node is touched).

## Pruned node (boot1 keeps 4096 blocks of state)
The indexer cannot read blocks whose state the node has dropped. Until a v2 archive node exists, the service starts `SILTAPP_INDEX_BEHIND=3000` blocks under the finalized head:
- the start is logged (`starting at block N (finalized H minus 3000)`), stored (meta `from`) and served as `from` in `/market/v1/status`; the pages show "Activity from block N. Earlier blocks aren't listed here yet";
- a block whose state is missing is never skipped: the index stalls on it, logs why and shows it as `error` in `/market/v1/status`;
- the Accounts snapshot reads only current state at the finalized head, so it is complete.
Later: build a v2 archive node (it re-executes every block from genesis; boot1 keeps every block), point `SILTAPP_INDEX_RPC` at it, delete the `silt-mainnet-indexer-data` volume, drop `SILTAPP_INDEX_BEHIND`, start again from block 1.
