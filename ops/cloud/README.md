# Run an independent Silt archive observer

Run the observer and its index on one persistent Linux machine. The observer verifies blocks from peers. The index reads the observer over loopback and stores public account and block history in SQLite. Once synchronized, these services can answer historical queries while the founding machine is offline. To see new blocks during PoW, at least one connected miner must keep producing them. Block 400,000 is the last mined block. From block 400,001, Silt v2 runs as a new chain from its own genesis and needs its own observer. If v2 isn't live yet, the founding validator keeps finalizing blocks on this chain as a bridge.

## Prepare the Linux host

Use Docker Engine with Compose, Python 3 and persistent storage for both the node and Docker's volumes. Use a shared VPC or a private authenticated point-to-point tunnel between the relay and observer. A Droplet in another region has a separate VPC by default. For a tunnel, use its two private addresses in place of the VPC addresses below, route only the peer addresses, and allow the service ports on that interface. Allocate an independent public IPv4 to the new host. Keep SSH restricted to operator access. Permit public inbound TCP 30334 for libp2p. Permit only the old relay's VPC address to reach private 8443 (RPC over TLS) and 8080 (certificate challenges). Ports 9944 and 8796 bind to loopback. Website ports 80 and 443 belong to the separate Siltapp web server on the new host's public IPv4. Apply restrictions in the DigitalOcean firewall as well as on the host.

1. Verify the signed founding bundle against its independently trusted release-key fingerprint. Copy only `silt-mainnet.raw.json` to `/srv/silt/chain/`. The archive reads the embedded runtime from the signed raw specification. [Founding release](https://github.com/project-silt/silt/releases/tag/silt-mainnet-v1-linux-arm64)
2. Select a native operator built from founding source `f8261659d9a29b0acb41101c9a1db1db98d1bd46` with the `steward-wire` feature. On arm64, load the verified founding image. The founding image is arm64. For an amd64 Droplet, use an independently verified native amd64 binary or build it yourself from the reviewed source and locked dependencies. A CI checksum delivered beside an unsigned executable alone does not authenticate a release. The runbook below assumes a verified binary at `/srv/silt/verified/silt-sdk-node` and the independently verified digest in `NODE_SHA256`. The history image builds from a reviewed Siltapp checkout.
3. Keep wallet, validator and steward accounts on their existing devices. The archive needs one new local network identity so peers can find it after a restart. The next commands initialize it on an empty data directory. Back up this file privately with the host's recovery material.

From the Siltapp repository on the new host, run the following as an operator with root access. Use the real public IP in `SILT_PUBLIC_PEER`. On arm64 substitute the signed local operator image ID for the amd64 build.

```sh
install -d -o 10001 -g 10001 -m 0700 /srv/silt/archive
docker build -f ops/cloud/node.Dockerfile --build-arg NODE_SHA256="$NODE_SHA256" \
  -t silt-archive:native /srv/silt/verified
docker build -f ops/history.Dockerfile -t siltapp-history:reviewed .
export SILT_NODE_IMAGE="$(docker image inspect -f '{{.Id}}' silt-archive:native)"
export SILT_HISTORY_IMAGE="$(docker image inspect -f '{{.Id}}' siltapp-history:reviewed)"
export SILT_RAW_SPEC=/srv/silt/chain/silt-mainnet.raw.json
export SILT_OBSERVER_DATA=/srv/silt/archive
export SILT_PUBLIC_PEER=/ip4/PUBLIC_IPV4/tcp/30334
python3 ops/cloud/preflight.py --init-peer
docker compose -f ops/cloud/compose.yaml up -d
```

Persist these five nonsecret environment settings in a root-owned deployment env file for subsequent Compose commands. On subsequent starts, use `preflight.py` without `--init-peer`. Allow time to download and verify blocks, then catch up the index. Restart policies survive host restarts when Docker starts at boot. Monitor free disk and index lag, set a disk budget, and expand before the archive exhausts it. Reserve space for multiple SQLite WAL files and database compaction. Keep a recoverable backup of the cloud peer identity on a separate device. Archive and index data can be replayed from existing peers that serve the complete chain.

## Verify before changing traffic

Keep the founder endpoint live while the cloud observer syncs. Run Node 24 on the observer to compare independent sources and to read the SQLite index through its API.

```sh
node ops/cloud/check.mjs --candidate http://127.0.0.1:9944/ \
  --history http://127.0.0.1:8796/history/v1 \
  --reference https://rpc.siltnetwork.org/
```

The check requires distinct peers, matching genesis, agreement on a recent fixed block, historical balances around the first mined reward's maturity at block 101, and an advancing chain and index. A failure during a mining pause calls for a new observation after production resumes. The chain tip can move while checking. Confirm the same fixed block over a second sample before promoting. Restart both cloud services with their persistent storage attached, repeat the check, and confirm their peer ID survives. On a separate network start a fresh observer with the **new cloud multiaddress as its only bootnode**, using the signed spec and an empty data directory. In the released raw spec the bootNodes list is empty. Verify it connects to that exact cloud peer, sees the signed genesis and continues past a common block. Independently verify external ports 9944 and 8796 are closed.

Publish both addresses in the joining guide, including the new node's full peer ID printed by the check. For the new address append `/p2p/ACTUAL_CLOUD_PEER_ID` to `SILT_PUBLIC_PEER`. Retain the founder's original address and ID. Miners using only the founder address need the additional address to bootstrap while that peer is offline. To test continued production without the founder, first identify an independently connected active miner, then arrange a controlled rehearsal using those nodes. Avoid taking the sole miner or bootnode offline on mainnet to demonstrate availability.

## Serve RPC with cloud-owned TLS

On the cloud observer install Certbot and the OpenSSL CLI. On Ubuntu 24.04 use the included container service. The pinned official HAProxy image includes OpenSSL 3.5.9 with the hybrid group `X25519MLKEM768`; it serves TLS independently of Ubuntu’s host OpenSSL. Pull the image while provisioning. Both certificate deployment and subsequent reload use that exact image.

```sh
apt-get update
apt-get install -y certbot openssl
install -m 0755 ops/cloud/gateway-container.sh /usr/local/sbin/silt-rpc-container
/usr/local/sbin/silt-rpc-container pull
install -m 0644 ops/cloud/silt-rpc-container.service /etc/systemd/system/silt-rpc.service
```

Debian 13 also has a native path. Install the distro `haproxy`, `openssl`, and `certbot` packages, use the supplied `silt-rpc.service` as `/etc/systemd/system/silt-rpc.service`, and omit the container helper. The validated Debian package combination was HAProxy 3.0.11-1+deb13u5 and OpenSSL 3.5.9-1~deb13u1. Check `haproxy -vv` and validate with the real configuration on the target. On this new dedicated host disable the distro's separate default HAProxy service if it occupies the website's ports. Both deployment paths give the Silt RPC gateway its own unit and leave the website on a separate listener.

Create the new config with the cloud host's actual private VPC IPv4. Set `CLOUD_VPC` in this shell. Review the rendered listener before proceeding.

```sh
install -d -m 0700 /etc/silt-rpc
sed "s/@VPC@/$CLOUD_VPC/g" ops/cloud/rpc.cfg.in > /etc/silt-rpc/gateway.cfg
install -m 0755 ops/cloud/renew-rpc.sh /usr/local/sbin/silt-rpc-renew
systemctl daemon-reload
```

Keep the existing relay's public TCP 443 upstream unchanged during issuance. Use the [relay staging and rollback steps](relay/README.md). Configure its public TCP 80 to forward the `rpc.siltnetwork.org` HTTP-01 challenge path to this Droplet's VPC address on 8080. Permit public TCP 80 at the **relay**. Keep this route for future automatic renewal. The new cloud observer listens for challenges only on the specified VPC address. Use an existing accepted ACME account or complete Certbot's account registration directly. Test with the staging CA, then issue the production certificate.

```sh
certbot certonly --standalone --http-01-address "$CLOUD_VPC" --http-01-port 8080 \
  --cert-name rpc.siltnetwork.org -d rpc.siltnetwork.org --dry-run
certbot certonly --standalone --http-01-address "$CLOUD_VPC" --http-01-port 8080 \
  --cert-name rpc.siltnetwork.org -d rpc.siltnetwork.org \
  --deploy-hook /usr/local/sbin/silt-rpc-renew
systemctl enable --now silt-rpc.service certbot.timer
certbot renew --cert-name rpc.siltnetwork.org --dry-run
```

The deploy hook verifies the certificate for the RPC hostname, validates HAProxy with the new certificate and key, and atomically installs them before reload. The TLS identity stays on the cloud observer. Test the private gateway **with the real hostname, SNI, trust chain and hybrid group** from the relay before sending normal traffic. An example request from the relay uses `curl --connect-to rpc.siltnetwork.org:443:CLOUD_VPC:8443` with the actual VPC IP. Do not disable certificate verification.

Switch only the relay's public RPC TCP 443 upstream to the validated VPC gateway on 8443. Leave the original public bootnode untouched. After cutover the old RPC URL points to the candidate. Supply a separate reference through a local loopback SSH forward to the founder RPC, or use a second known independent archive that retains historical state. Run the check from outside the VPC, replacing 19944 with that reference's forwarded port.

```sh
node ops/cloud/check.mjs --public --candidate https://rpc.siltnetwork.org/ \
  --history https://rpc.siltnetwork.org/history/v1 --reference http://127.0.0.1:19944/
```

This checks cross-origin preflight and POST, a real WSS genesis query and historical account state. Also open the explorer in a supported browser and check that its WSS head subscription advances and a block or account opens on Siltapp. Use the Silt repository's `packages/silt-testnet/check_browser_rpc.mjs --explorer` for the wallet and Polkadot.js browser-origin checks. Recheck after a cloud restart. Roll back only the relay RPC upstream if the public checks fail. Keep the Mac tunnel available through the rollback window. The new observer's established HTTPS certificate renewal uses the cloud HTTP-01 route independently of that tunnel.
