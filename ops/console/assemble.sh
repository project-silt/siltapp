#!/bin/sh
# Assembles a Silt Console package for hosting: ops/console/assemble.sh OUT_DIR
# Builds dist-console from the committed tree (refuses a dirty portal-next/portal), runs the guard, and writes
# OUT_DIR/site/ (the files to serve), OUT_DIR/site/SHA256SUMS and OUT_DIR/site/version.txt (the commit).
set -eu
OUT="${1:-}"; ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
[ -n "$OUT" ] || { echo "usage: assemble.sh OUT_DIR   (ASSEMBLE_CHECK_ONLY=1 runs only the safety checks)" >&2; exit 2; }
# W7 CON-L3: never delete something that is not a package folder of ours. Compare absolute paths; nothing is created or deleted before these checks pass.
case "$OUT" in /*) ;; *) OUT="$PWD/$OUT" ;; esac
OUT="${OUT%/}"
case "$OUT" in
  ""|"$HOME"|"$ROOT") echo "Refusing OUT=${OUT:-/}: it is /, your home or the repo." >&2; exit 2 ;;
esac
case "$ROOT/" in "$OUT"/*) echo "Refusing OUT=$OUT: it contains the repo." >&2; exit 2 ;; esac
case "$HOME/" in "$OUT"/*) echo "Refusing OUT=$OUT: it contains your home." >&2; exit 2 ;; esac
cd "$ROOT"
# Tracked changes AND untracked files (other than .DS_Store) in what the build imports: commit or remove them first.
DIRTY="$(git status --porcelain --untracked-files=all -- portal-next portal vendor chain | grep -v '\.DS_Store$' || true)"
if [ -n "$DIRTY" ]; then echo "Uncommitted or untracked files in portal-next, portal, vendor or chain; commit or remove them first:" >&2; echo "$DIRTY" | head -10 >&2; exit 1; fi
[ "${ASSEMBLE_CHECK_ONLY:-}" = 1 ] && { echo "checks passed for OUT=$OUT"; exit 0; }
COMMIT="$(git rev-parse HEAD)"
cd portal-next
npx tsc --noEmit
node scripts/console-hidelist.mjs --live   # the saved copies AND both live nodes; an unreadable node stops the release (W7 HIDE-2)
npx vite build --config vite.console.config.ts >/dev/null
node scripts/console-guard.mjs
rm -rf "$OUT"; mkdir -p "$OUT/site"
cp -R dist-console/. "$OUT/site/"
printf '%s\n' "$COMMIT" > "$OUT/site/version.txt"
( cd "$OUT/site" && find . -type f ! -name SHA256SUMS | sed 's|^\./||' | LC_ALL=C sort | xargs shasum -a 256 > SHA256SUMS )
echo "commit $COMMIT"; wc -l < "$OUT/site/SHA256SUMS" | xargs echo "files in SHA256SUMS:"; shasum -a 256 "$OUT/site/SHA256SUMS"
