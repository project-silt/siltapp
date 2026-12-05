#!/bin/sh
# Build from a clean checkout. Pass a fresh directory for a local preview.
set -eu
umask 022
cd "$(dirname "$0")/.."
output=${1:-siltapp-public}
mkdir "$output"
mkdir "$output/vendor" "$output/evidence"
cp index.html theme.js style.css market.css silt.svg snapshot.json \
  app.mjs site.mjs data.mjs live.mjs block-clock.mjs history-ui.mjs subnet-read.mjs subnet-ui.mjs \
  wallet-bridge.mjs "$output/"
cp vendor/address.mjs vendor/wallet-network.mjs vendor/LICENSE-noble \
  vendor/LICENSE-scure "$output/vendor/"
cp evidence/stocktensor.json "$output/evidence/"

# The chain checkout carries its Apache license and notices at the repository root.
if [ -f LICENSE ]; then
  cp LICENSE NOTICE "$output/"
else
  cp ../../LICENSE ../../NOTICE "$output/"
fi
