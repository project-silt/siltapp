# Run the Siltapp history index

The public explorer reads one index that follows an archive observer. Browsers can look up a block thousands of heights back without asking the observer to scan it again. The database contains public chain records and can be rebuilt from genesis. Keep the database volume across restarts.

## Start on an observer

Run these commands in the Siltapp repository on a host with Docker. Set `OBSERVER` to the archive observer's container name. Its JSON-RPC listener must be reachable on port 9944 inside that container's network namespace.

```sh
OBSERVER=silt-mainnet
docker build --network none -f ops/history.Dockerfile -t siltapp-history:local .
docker volume create siltapp-history-data
docker run -d --name siltapp-history --restart unless-stopped \
  --network "container:$OBSERVER" --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 96 --memory 384m --cpus 0.5 \
  --mount type=volume,src=siltapp-history-data,dst=/data \
  --tmpfs /tmp:rw,nosuid,nodev,noexec,size=16m \
  --log-opt max-size=4m --log-opt max-file=2 siltapp-history:local
```

The service listens on loopback port 8796. The default chain is Silt mainnet. To test a separate archive, use its own database volume and set `SILT_HISTORY_GENESIS` to its block-zero hash. No signing key is required. Verify the chain identity and watch the indexed height approach the current height.

```sh
docker exec siltapp-history node -e "fetch('http://127.0.0.1:8796/history/v1/status').then(r => r.json()).then(console.log)"
```

## Serve the public API

On the HTTPS origin used by the site, forward only `GET /history/v1/` and its child paths to the loopback service, preserving the path and query. Bound connections and queue time separately from wallet RPC. Keep the existing RPC POST and explorer WebSocket routes. The browser uses `https://rpc.siltnetwork.org/history/v1/` from `https://siltapp.io`. Check a real cross-origin account lookup before deploying the frontend.

Monitor index lag, free disk and the observer's block progress. A stopped index leaves a last-known height. If the observer is replaced, reconnect the history container to its network namespace and reuse the database volume. If the volume needs rebuilding, keep the site's backfill indicator visible until it catches up. Each index serves the genesis it was created for.
