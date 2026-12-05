# Host Siltapp on DigitalOcean

The mainnet explorer at `siltapp.io` gets blocks, balances and indexed history from `rpc.siltnetwork.org`. The demo at `localnet.siltapp.io` serves the recorded subnet rehearsal and order books from local test runs. Both websites use the same static release. The demo's browser policy allows data reads from its own origin. A read-only archive observer and the history index provide the mainnet data service. [History service](HISTORY.md)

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

The command builds into a new release directory and switches the `current` link atomically. Use an account that can write to `/srv/siltapp/web` and run Docker. Caddy obtains and renews certificates for the apex, www and localnet hostnames using public ACME validation. Its named volumes retain certificate state across container replacement. [Automatic HTTPS](https://caddyserver.com/docs/automatic-https)

To rehearse on a workstation with Docker and Compose 2.24.4 or newer, run `python3 ops/site/rehearse.py`. It creates a disposable private certificate authority on an isolated Docker network. It checks the three hostnames, recording redirects, per-site connection policies, release updates and rollback across a server restart.

### Add the demo hostname

For an existing `siltapp.io` deployment, add a `localnet` CNAME pointing to `siltapp.io.` in the authoritative DNS zone. For a new installation, configure the apex A record with the Droplet’s public IPv4 and point both `www` and `localnet` to the apex. Advertise an AAAA record only when the website also serves that IPv6 address.

Use the persistent deployment checkout for the website’s Compose project. Update its Caddyfile and deploy the release containing the two site modes. Recreating the website container picks up the updated bind-mounted Caddyfile even when Git has replaced the file. Set `SILTAPP_PUBLIC_IPV4` to the existing public address before running Compose.

```sh
python3 ops/site/release.py /srv/siltapp/web
docker compose -f ops/site/compose.yaml up -d --force-recreate website
```

After DNS propagation and certificate issuance, verify the site and the demo recording.

```sh
curl -fsSI https://siltapp.io/
curl -fsSI https://localnet.siltapp.io/
curl -fsS https://localnet.siltapp.io/evidence/stocktensor.json -o /tmp/stocktensor-served.json
cmp /tmp/stocktensor-served.json /srv/siltapp/web/current/evidence/stocktensor.json
curl -sSI https://siltapp.io/snapshot.json
curl -sSI https://www.siltapp.io/
```

The mainnet snapshot URL redirects to the corresponding demo file. The www hostname redirects to the apex. In a browser, open [mainnet block 1](https://siltapp.io/#explorer/1) and its payout address, then open the [localnet demo](https://localnet.siltapp.io/) and select its [recorded trading terminal](https://localnet.siltapp.io/#trade/VEC/terminal) or [Stocktensor rehearsal](https://localnet.siltapp.io/#subnets/recorded/SN1).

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

For a rollback across the original site split, also restore the matching Caddyfile and recreate the website container. Earlier app versions fetched recordings on the apex origin.

## Alternative: use App Platform for the website

The single-component template creates one **Static Site**, `explorer`. Review the cost estimate and start on its assigned `ondigitalocean.app` address. Use the assigned hostname to review static asset delivery. The production explorer and localnet demo are selected by their configured origins. [Open the DigitalOcean deploy form](https://cloud.digitalocean.com/apps/new?repo=https://github.com/project-silt/siltapp/tree/main)

DigitalOcean documents that App Platform does not support adding DNSSEC-enabled custom domains. For a DNSSEC-signed `siltapp.io`, use the Droplet route above for production. Verify any future provider changes before pointing that domain to App Platform. [Domain requirements](https://docs.digitalocean.com/products/app-platform/how-to/manage-domains/)

The template uses a public Git URL. To enable automatic deployments on pushes to `main`, connect the GitHub repository in the app's source settings. The public Git source also supports deploying the latest commit from the dashboard. App Platform publishes a free static allowance and separate outbound transfer charges. [Source settings](https://docs.digitalocean.com/products/app-platform/how-to/manage-source-repo/) · [Pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/)

Both hosting options run `sh ops/build-static.sh` to select the same browser files, licenses and public Stocktensor recording. To inspect a local build, pass a fresh output directory to that command.
