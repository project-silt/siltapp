# Host Siltapp on DigitalOcean

Siltapp has two parts. The website serves the explorer interface and its downloadable Stocktensor recording. The browser gets live blocks, balances and indexed history from `rpc.siltnetwork.org`. Move both the archive observer and the history index to persistent storage on an always-on host so those reads continue when the founder's computer goes offline. A read-only observer follows blocks that other nodes produce. [History service](HISTORY.md)

## Use the observer Droplet for the website

The website can share the observer's Droplet. Caddy serves a directory of public files on the Droplet's public IPv4 ports 80 and 443. The site container has its own Docker network, TLS certificate storage and read-only website files. The observer's RPC and history services keep their separate listeners. The existing relay can forward to private ports 8443 and 8080 for `rpc.siltnetwork.org`. Keep those private ports restricted to the relay.

This route works with DNSSEC at the current registrar. It also keeps the website at its production origin, `https://siltapp.io`, which the wallet RPC gateway already permits. To set up the data services, use the [archive observer and history cutover guide](cloud/README.md).

### Prepare the server

On the new Linux Droplet, install Docker Engine with Compose, Git and Python 3. Allow public TCP ports 80 and 443 for the website. From the public Siltapp repository, build a release and start its web server. Set the address below to the primary **public IPv4 assigned to this Droplet**.

```sh
git clone https://github.com/project-silt/siltapp.git
cd siltapp
export SILTAPP_PUBLIC_IPV4=YOUR_DROPLET_PUBLIC_IPV4
python3 ops/site/release.py /srv/siltapp/web
docker compose -f ops/site/compose.yaml config --quiet
docker compose -f ops/site/compose.yaml up -d
```

The command builds into a new release directory and switches the `current` link atomically. Use an account that can write to `/srv/siltapp/web` and run Docker. Caddy obtains and renews certificates for the apex and www using public ACME validation. Its named volumes retain certificate state across container replacement. [Automatic HTTPS](https://caddyserver.com/docs/automatic-https)

To rehearse on a workstation with Docker and Compose 2.24.4 or newer, run `python3 ops/site/rehearse.py`. It creates a disposable private certificate authority on an isolated Docker network. It checks both hostnames, the redirects, served files and headers, and a release update and rollback across a server restart.

### Move the domain

1. Save the existing apex and www records and TTLs. If DNS change timing matters, lower the TTL and wait one previous TTL before cutover. Keep the existing website serving through propagation.
2. At the registrar's DNS provider, replace the four GitHub Pages apex A records with one `@` A record for the new public IPv4. Set `www` to a CNAME pointing to `siltapp.io`. Remove any obsolete website AAAA records unless the new web server actually serves that IPv6 address. Preserve DNSSEC, TXT, mail and unrelated service records. These edits are for **siltapp.io**.
3. After the new DNS answers appear and Caddy reports a valid certificate for each name, verify both HTTPS routes. First-time certificate issuance can take a few minutes after the domain points to this server.

```sh
curl --resolve "siltapp.io:443:$SILTAPP_PUBLIC_IPV4" -fsS https://siltapp.io/evidence/stocktensor.json -o /tmp/stocktensor-served.json
cmp /tmp/stocktensor-served.json /srv/siltapp/web/current/evidence/stocktensor.json
curl --resolve "www.siltapp.io:443:$SILTAPP_PUBLIC_IPV4" -sSI https://www.siltapp.io/
```

From another internet connection, open [Stocktensor's recorded localnet](https://siltapp.io/#subnets/recorded/SN1), then open [mainnet block 1](https://siltapp.io/#explorer/1) and select its payout address. The first check verifies static content. The second exercises the public observer and history index. Test live block progression independently after moving the observer.

If the new host fails HTTPS checks, restore the saved A and www records at the DNS provider while the old site is still online. DNS caches can retain either destination until expiry.

### Update or roll back a website release

Run these from the repository. The web server continues using its existing certificates across content changes.

```sh
git pull --ff-only
python3 ops/site/release.py /srv/siltapp/web
```

To undo a content change, pass the exact prior release name printed by the preceding command.

```sh
python3 ops/site/release.py /srv/siltapp/web --use release-PRIOR_ID
```

## Alternative: use App Platform for the website

The single-component template creates one **Static Site**, `explorer`. Review the cost estimate and start on its assigned `ondigitalocean.app` address. Test the recording there by appending `/#subnets/recorded/SN1`. This can run alongside the current public host. [Open the DigitalOcean deploy form](https://cloud.digitalocean.com/apps/new?repo=https://github.com/project-silt/siltapp/tree/main)

DigitalOcean documents that App Platform does not support adding DNSSEC-enabled custom domains. For a DNSSEC-signed `siltapp.io`, use the Droplet route above for production. Verify any future provider changes before pointing that domain to App Platform. [Domain requirements](https://docs.digitalocean.com/products/app-platform/how-to/manage-domains/)

The template uses a public Git URL. To enable automatic deployments on pushes to `main`, connect the GitHub repository in the app's source settings. The public Git source also supports deploying the latest commit from the dashboard. App Platform publishes a free static allowance and separate outbound transfer charges. [Source settings](https://docs.digitalocean.com/products/app-platform/how-to/manage-source-repo/) · [Pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/)

Both hosting options run `sh ops/build-static.sh` to select the same browser files, licenses and public Stocktensor recording. To inspect a local build, pass a fresh output directory to that command.
