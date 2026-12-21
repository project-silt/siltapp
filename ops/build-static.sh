#!/bin/sh
# Build from a clean checkout. Pass a fresh directory for a local preview.
set -eu
# RETIRED. This built the first Silt site (the old root page), which describes a design that is not
# the launch design. Nothing may deploy it. ops/site/release.py and .do/deploy.template.yaml call it
# and now fail here, before anything is created.
echo "build-static: this old site is retired. Use ops/build-portal.sh, or siltapp-site for v1." >&2
exit 1
umask 022
cd "$(dirname "$0")/.."
output=${1:-siltapp-public}
mkdir "$output"
mkdir "$output/vendor" "$output/evidence" "$output/chain"
cp theme.js style.css market.css silt.svg snapshot.json \
  app.mjs site.mjs data.mjs live.mjs block-clock.mjs history-ui.mjs subnet-read.mjs subnet-ui.mjs \
  wallet-bridge.mjs "$output/"
cp vendor/address.mjs vendor/wallet-network.mjs vendor/LICENSE-noble \
  vendor/LICENSE-scure "$output/vendor/"
cp evidence/stocktensor.json "$output/evidence/"
cp chain/config.mjs chain/index.mjs chain/legacy.mjs chain/milestones.mjs chain/v2.mjs chain/xxhash.mjs "$output/chain/"

# Each host serves its own preview even to clients that never run JavaScript.
write_entry() {
  awk -v title="$1" -v description="$2" '
    /<title>/ {
      print "  <title>" title "</title>"
      print "  <meta property=\"og:title\" content=\"" title "\">"
      next
    }
    /<meta name="description"/ {
      print "  <meta name=\"description\" content=\"" description "\">"
      print "  <meta property=\"og:description\" content=\"" description "\">"
      next
    }
    { print }
  ' index.html > "$output/$3"
}
write_entry "Siltapp · Mainnet explorer" \
  "Follow live blocks, look up accounts and explore registered subnets on Silt mainnet." index.html
write_entry "Silt Localnet · Recorded demos" \
  "Explore recorded test runs. Preview an order with test tokens or follow a Stocktensor forecast through grading and payout." localnet.html

# The chain checkout carries its Apache license and notices at the repository root.
if [ -f LICENSE ]; then
  cp LICENSE NOTICE "$output/"
else
  cp ../../LICENSE ../../NOTICE "$output/"
fi
