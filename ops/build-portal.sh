#!/bin/sh
# Static build of the v2 portal alone (testnet.siltapp.io). ops/build-static.sh is retired; the launch layout is
# assembled from this script's output, portal-next and the v1 site, not from build-static.sh. Build from a clean checkout into a fresh directory:
#   ops/build-portal.sh /path/to/out
# Serves as: /              -> a link to /portal-next/ (the host should redirect / to /portal-next/, keeping the #fragment)
#            /portal-old/   the earlier portal, kept as the fallback; the network comes from the host name (portal/config.mjs)
# The rebuilt portal (portal-next, a Vite build) is built and uploaded separately as /portal-next/.
# Tests, e2e scripts and the mock data and mock wallet (data/mock*) are left out: a release has no mock code at all.
# (Locally, run the portal from the portal/ folder itself to get the mock chain.)
set -eu
umask 022
cd "$(dirname "$0")/.."
output=${1:?usage: ops/build-portal.sh OUTPUT_DIR}
# A release is built from committed files only: refuse local edits to what it ships.
if [ -n "$(git status --porcelain -- portal portal-next chain vendor ops silt.svg)" ]; then
  echo "build-portal: uncommitted changes in portal/, portal-next/, chain/, vendor/ or ops/; commit or stash them first" >&2; exit 1
fi
# Every script that ships must parse (a syntax error would otherwise build fine and serve a broken page).
for f in $(find portal chain vendor -name '*.mjs' ! -path 'portal/e2e/*' ! -name '*.test.mjs' | sort); do
  node --check "$f" || { echo "build-portal: $f does not parse (node --check)" >&2; exit 1; }
done
node ops/check-pages.mjs || exit 1
mkdir "$output"
mkdir -p "$output/portal-old" "$output/chain" "$output/vendor/lightweight-charts"
for f in $(cd portal && find . -type f \( -name '*.mjs' -o -name '*.css' -o -name '*.html' \) ! -name '*.test.mjs' ! -path './e2e/*' ! -path './data/mock*' | sort); do
  mkdir -p "$output/portal-old/$(dirname "$f")"
  cp "portal/$f" "$output/portal-old/$f"
done
mkdir -p "$output/portal-old/icons" && cp portal/icons/* "$output/portal-old/icons/"
if find "$output/portal-old" -name '*mock*' | grep -q . || grep -rlE 'installMockWallet' "$output/portal-old" | grep -qv '/app.mjs$'; then echo "build-portal: mock code in the release" >&2; exit 1; fi
cp chain/xxhash.mjs "$output/chain/"
cp vendor/address.mjs vendor/LICENSE-noble vendor/LICENSE-scure "$output/vendor/"
cp vendor/lightweight-charts/LICENSE vendor/lightweight-charts/lightweight-charts.standalone.production.mjs "$output/vendor/lightweight-charts/"
cp silt.svg "$output/"
# Public hosts never talk to local nodes: drop the 127.0.0.1 / localhost sources from the page's CSP.
sed -e 's#; frame-ancestors '"'"'none'"'"'##' -e 's# ws://127.0.0.1:\* ws://localhost:\*##' -e 's# http://127.0.0.1:\* http://localhost:\*##' portal/index.html > "$output/portal-old/index.html"
grep -q "connect-src 'self' wss: https:;" "$output/portal-old/index.html" || { echo "build-portal: CSP not as expected" >&2; exit 1; }
cat > "$output/index.html" <<'HTML'
<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta http-equiv="refresh" content="0; url=portal-next/"><title>siltapp</title><link rel="icon" href="silt.svg"></head>
<body><p><a href="portal-next/">Open siltapp</a></p></body></html>
HTML
git rev-parse --short HEAD > "$output/portal-old/version.txt"
echo "portal build: $(find "$output" -type f | wc -l | tr -d ' ') files in $output (commit $(git rev-parse --short HEAD))"
