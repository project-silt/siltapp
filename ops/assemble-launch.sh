#!/bin/sh
# Assembles the siltapp.io launch folder from committed files. Nothing is uploaded or activated.
#   ops/assemble-launch.sh OUTPUT_DIR V1_SITE_DIR V1_COMMIT [--rehearsal]
# Layout:  /              the portal (portal-next release build)
#          /portal-old/   the earlier portal (fallback)
#          /v1/           the first Silt chain's explorer (V1_SITE_DIR = siltapp-site's ops/build-static.sh output)
#          /chain /vendor /silt.svg   shared files the old portal loads from one level up
#          /version.txt, /portal-old/version.txt, /v1/version.txt   the commits they were built from
#          /SHA256SUMS    every file, sorted; compare it with what the server holds after upload
# Without --rehearsal this is the launch build and refuses to run unless:
#   - the tree is clean (build-portal.sh and release-guard check it too),
#   - the mainnet network in portal/config.mjs has a pinned genesis hash (so the placeholder cannot ship),
#   - the page's CSP then lists only 'self' and the mainnet node and indexer (no testnet host).
# --rehearsal builds the same layout with every network allowed in the CSP and no genesis check, for
# trying the assembly on a scratch host. Never upload a --rehearsal build to siltapp.io.
# Needs: node, pnpm and portal-next/node_modules (pnpm install in portal-next).
set -eu
umask 022
cd "$(dirname "$0")/.."
root=$(pwd)
out=${1:?usage: ops/assemble-launch.sh OUTPUT_DIR V1_SITE_DIR V1_COMMIT [--rehearsal]}
v1=${2:?missing V1_SITE_DIR}
v1commit=${3:?missing V1_COMMIT}
mode=${4:-launch}
case "$mode" in launch|--rehearsal) ;; *) echo "assemble-launch: unknown option $mode" >&2; exit 1;; esac
[ -f "$v1/index.html" ] || { echo "assemble-launch: $v1 has no index.html (build siltapp-site with its ops/build-static.sh)" >&2; exit 1; }
printf %s "$v1commit" | grep -Eq '^[0-9a-f]{7,40}$' || { echo "assemble-launch: V1_COMMIT must be a git commit hash" >&2; exit 1; }
if [ -n "$(git status --porcelain -- portal portal-next chain vendor ops silt.svg)" ]; then
  echo "assemble-launch: uncommitted changes; commit them first" >&2; exit 1
fi
if [ "$mode" = launch ]; then
  node --input-type=module -e '
    import {NETWORKS, hasPinnedGenesis} from "./portal/config.mjs";
    if (!hasPinnedGenesis(NETWORKS.mainnet) || !NETWORKS.mainnet.endpoint || !NETWORKS.mainnet.indexer) { console.error("assemble-launch: the mainnet network in portal/config.mjs is not complete (endpoint, indexer, pinned genesis). Not a launch build."); process.exit(1); }
    if (!/^\.\.\/v1\//.test((await import("./portal/config.mjs")).V1_EXPLORER_URL)) { console.error("assemble-launch: V1_EXPLORER_URL does not point at /v1/."); process.exit(1); }
  ' || exit 1
fi
mkdir "$out"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
# 1. the earlier portal and its shared files
sh ops/build-portal.sh "$tmp/old" >/dev/null
# 2. the portal-next release build (release-guard, tsc, vite build, version stamp)
( cd portal-next
  if [ "$mode" = launch ]; then SILT_RELEASE_NETWORKS=mainnet pnpm --config.verify-deps-before-run=false build; else pnpm --config.verify-deps-before-run=false build; fi ) >/dev/null
cp -R portal-next/dist/. "$out/"
mkdir -p "$out/portal-old" "$out/v1"
cp -R "$tmp/old/portal-old/." "$out/portal-old/"
for d in chain vendor; do
  [ -e "$out/$d" ] && { echo "assemble-launch: $d collides with a portal-next file" >&2; exit 1; }
  cp -R "$tmp/old/$d" "$out/$d"
done
cmp -s "$tmp/old/silt.svg" "$out/silt.svg" 2>/dev/null || { [ -e "$out/silt.svg" ] && echo "assemble-launch: note: portal-next's silt.svg is kept; the old portal's differs" >&2 || cp "$tmp/old/silt.svg" "$out/silt.svg"; }
cp -R "$v1/." "$out/v1/"
printf '%s\n' "$v1commit" > "$out/v1/version.txt"
# 3. checks
fail() { echo "assemble-launch: $*" >&2; exit 1; }
here=$(git rev-parse --short HEAD)
[ "$(cat "$out/version.txt")" = "$here" ] || fail "version.txt is not this commit"
[ "$(cat "$out/portal-old/version.txt")" = "$here" ] || fail "portal-old/version.txt is not this commit"
[ -f "$out/index.html" ] && [ -f "$out/portal-old/index.html" ] && [ -f "$out/v1/index.html" ] || fail "a page is missing"
if grep -rlE 'installMockWallet' "$out" --include='*.js' --include='*.mjs' --include='*.html' | grep -v '/portal-old/app.mjs$' | grep -q .; then fail "mock wallet code in the build"; fi
if [ "$mode" = launch ]; then
  csp=$(grep -o "connect-src [^;]*;" "$out/index.html" | head -1)
  want=$(node --input-type=module -e 'import {NETWORKS as N} from "./portal/config.mjs"; const m=N.mainnet; console.log("connect-src \x27self\x27 "+[new URL(m.endpoint).origin.replace(/^https:/,"wss:"), new URL(m.indexer).origin].join(" ")+";")')
  [ "$csp" = "$want" ] || fail "CSP is \"$csp\", expected \"$want\""
  grep -rlE 'testnet-rpc|testnet\.siltapp|testnet-faucet' "$out/index.html" >/dev/null && fail "a testnet host is in the page CSP"
fi
( cd "$out" && find . -type f ! -name SHA256SUMS | sort | sed 's#^\./##' | while read -r f; do shasum -a 256 "$f"; done > SHA256SUMS )
echo "launch assembly ($mode): $(find "$out" -type f | wc -l | tr -d ' ') files in $out (portal $here, v1 $v1commit)"
