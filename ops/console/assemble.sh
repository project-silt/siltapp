#!/bin/sh
# Assembles a Silt Console package for hosting: ops/console/assemble.sh OUT_DIR
# Builds dist-console from the committed tree (refuses a dirty portal-next/portal), runs the guard, and writes
# OUT_DIR/site/ (the files to serve), OUT_DIR/site/SHA256SUMS and OUT_DIR/site/version.txt (the commit).
set -eu
OUT="$1"; ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
if [ -n "$(git status --porcelain -- portal-next portal vendor chain | grep -v '^??' || true)" ]; then echo "Uncommitted changes in portal-next, portal, vendor or chain: commit first." >&2; exit 1; fi
COMMIT="$(git rev-parse HEAD)"
cd portal-next
npx tsc --noEmit
npx vite build --config vite.console.config.ts >/dev/null
node scripts/console-guard.mjs
rm -rf "$OUT"; mkdir -p "$OUT/site"
cp -R dist-console/. "$OUT/site/"
printf '%s\n' "$COMMIT" > "$OUT/site/version.txt"
( cd "$OUT/site" && find . -type f ! -name SHA256SUMS | sed 's|^\./||' | LC_ALL=C sort | xargs shasum -a 256 > SHA256SUMS )
echo "commit $COMMIT"; wc -l < "$OUT/site/SHA256SUMS" | xargs echo "files in SHA256SUMS:"; shasum -a 256 "$OUT/site/SHA256SUMS"
