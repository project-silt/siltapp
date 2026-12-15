# Run the siltapp market indexer

The portal's candles, recent trades, 24 h stats, order history, rewards and activity come from this
index (E9). The order book, balances and staking are read live from the node and work without it.
Plan: run it next to siltapp's dedicated RPC node (E10). Being built: hosting and the public route.

## Needs

- A Silt v2 node it can reach over HTTP JSON-RPC, with **all state kept** (`--state-pruning
  archive`): the indexer reads each block's events from state, and a pruned node only keeps the
  last 256 blocks. A node that is pruned works only if the index never falls more than ~256 blocks
  behind, so use an archive node.
- One small container: under 0.5 CPU and 256 MB at testnet load; the database grows with trades
  (about 200 bytes a trade).

## Start

```sh
NODE=silt-rpc            # the RPC node's container name
docker build --network none -f ops/indexer.Dockerfile -t siltapp-indexer:local .
docker volume create siltapp-indexer-data
docker run -d --name siltapp-indexer --restart unless-stopped \
  --network "container:$NODE" --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 64 --memory 256m --cpus 0.5 \
  --mount type=volume,src=siltapp-indexer-data,dst=/data \
  -e SILTAPP_INDEX_FROM=1 -e SILTAPP_INDEX_GENESIS=0x… \
  --log-opt max-size=4m --log-opt max-file=2 siltapp-indexer:local
docker exec siltapp-indexer node -e "fetch('http://127.0.0.1:8798/v1/status').then(r => r.json()).then(console.log)"
```

The mainnet is a fresh chain that starts at block 0 under the signed genesis, so it also uses `SILTAPP_INDEX_FROM=1`, with the signed genesis hash. The indexer refuses to start if the node's genesis differs from `SILTAPP_INDEX_GENESIS` (or from the one it stored). For the testnet, use its own genesis hash.

## Serve it

Forward only `GET /market/v1/…` on the RPC origin to the loopback port, set
`SILTAPP_INDEX_PREFIX=/market`, and put that URL (`https://…/market`) in `portal/config.mjs` as the
network's `indexer`. The portal's CSP already allows `https:` connections.

## Watch

`/v1/status`: `height` should stay within a few blocks of `finalized`. If the node is replaced,
point the container at the new one and keep the volume; the stored genesis must match. To rebuild,
delete the volume and start again from `SILTAPP_INDEX_FROM`.
