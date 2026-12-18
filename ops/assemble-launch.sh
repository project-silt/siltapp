#!/bin/sh
# Assembles the siltapp.io launch folder from COMMITTED files only. Nothing is uploaded or activated.
#   ops/assemble-launch.sh OUTPUT_DIR V1_REPO [--rehearsal]
# V1_REPO is a git checkout of siltapp-site (the first Silt chain's explorer). Both repositories are
# cloned fresh from their committed HEAD into a temporary folder and built there, so ignored files, local
# edits and another worktree's node_modules cannot get in; the v1 commit written to /v1/version.txt is
# the commit that was built.
# Layout:  /              the portal (portal-next release build)
#          /portal-old/   the earlier portal (fallback)
#          /v1/           the first Silt chain's explorer
#          /chain /vendor /silt.svg   shared files the old portal loads from one level up
#          /version.txt, /portal-old/version.txt, /v1/version.txt   the commits they were built from
#          /SHA256SUMS    every file, sorted; compare it with what the server holds after upload
# Without --rehearsal this is the launch build and refuses to run unless:
#   - both trees are clean,
#   - the mainnet network in portal/config.mjs is complete: endpoint and a pinned genesis hash (the indexer is optional: none at launch) that
#     differs from the testnet's, on origins that differ from the testnet's,
#   - SILT_GENESIS_FILE names the signed mainnet-genesis.json (its .sig beside it): it must verify against the pinned release
#     key (ops/set-mainnet-genesis.mjs) and its genesis_hash must be exactly the one in portal/config.mjs,
#   - V1_EXPLORER_URL points at /v1/ and the v1 site reads the first chain from v1-rpc.siltnetwork.org,
#   - EVERY page on the origin (the portal, /portal-old/ and each page under /v1/) carries a Content-Security-Policy
#     that lists only the mainnet origins (the v1 explorer also its own two nodes), and no `wss: https:` wildcard.
# --rehearsal builds the same layout without the launch checks, for trying the assembly on a scratch host. What it
# allows: the earlier portal keeps its wildcard policy (`connect-src 'self' wss: https:`), /v1/ gets no policy of its
# own here, and portal-next lists the origins of every network in portal/config.mjs (the testnet today; the mainnet
# once its endpoint and indexer are set), so it cannot reach a scratch chain unless the page runs on 127.0.0.1 with ?node=.
# There is no genesis check. It writes a REHEARSAL file at the root (listed in SHA256SUMS): the upload
# step refuses any folder that contains it when the target is siltapp.io. A launch build never has one.
# Needs: node, pnpm, git. The portal build runs `pnpm install --frozen-lockfile` (set ASSEMBLE_OFFLINE=1 to use
# only pnpm's local store).
set -eu
umask 022
src=$(cd "$(dirname "$0")/.." && pwd -P)
usage="usage: ops/assemble-launch.sh OUTPUT_DIR V1_REPO [--rehearsal]"
out_arg=${1:?$usage}
v1_arg=${2:?$usage}
mode=${3:-launch}
fail() { echo "assemble-launch: $*" >&2; exit 1; }
case "$mode" in launch|--rehearsal) ;; *) fail "unknown option $mode";; esac
# Absolute paths first: everything below changes directory.
case "$out_arg" in /*) out=$out_arg;; *) out=$(pwd -P)/$out_arg;; esac
v1repo=$(cd "$v1_arg" 2>/dev/null && pwd -P) || fail "V1_REPO $v1_arg is not a folder"
[ ! -e "$out" ] || fail "$out already exists"
final=$out
git -C "$v1repo" rev-parse --git-dir >/dev/null 2>&1 || fail "$v1repo is not a git checkout (give the siltapp-site repository, not a build folder)"
[ -z "$(git -C "$src" status --porcelain -- portal portal-next chain vendor ops silt.svg)" ] || fail "uncommitted changes in $src; commit them first"
[ -z "$(git -C "$v1repo" status --porcelain)" ] || fail "uncommitted changes in $v1repo; commit them first"
v1commit=$(git -C "$v1repo" rev-parse --short HEAD)

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
out=$work/out # built here and moved to the target only when every check has passed: a failed run leaves nothing behind
git clone -q --no-hardlinks "$src" "$work/src"
git clone -q --no-hardlinks "$v1repo" "$work/v1src"
[ "$(git -C "$work/src" rev-parse HEAD)" = "$(git -C "$src" rev-parse HEAD)" ] || fail "the clone is not at the working copy's HEAD"
[ "$(git -C "$work/v1src" rev-parse HEAD)" = "$(git -C "$v1repo" rev-parse HEAD)" ] || fail "the v1 clone is not at its HEAD"

# The network config the pages will be built from, checked in the clone.
cd "$work/src"
here=$(git rev-parse --short HEAD)
want_connect=$(node --input-type=module -e '
  import {NETWORKS as N} from "./portal/config.mjs";
  const m = N.mainnet;
  if (!m.endpoint) { console.log("INCOMPLETE"); process.exit(0); }
  console.log("connect-src \x27self\x27 " + [new URL(m.endpoint).origin.replace(/^https:/, "wss:"), ...(m.indexer ? [new URL(m.indexer).origin] : [])].join(" ") + ";");')
if [ "$mode" = launch ]; then
  node --input-type=module -e '
    import {NETWORKS as N, hasPinnedGenesis, V1_EXPLORER_URL} from "./portal/config.mjs";
    const m = N.mainnet, t = N.testnet, bad = [];
    if (!hasPinnedGenesis(m) || !m.endpoint) bad.push("the mainnet network in portal/config.mjs is not complete (endpoint, pinned genesis)");
    else {
      if (m.genesis === t.genesis) bad.push("the mainnet genesis is the testnet genesis");
      const o = u => u ? new URL(u).origin : null;
      for (const k of ["endpoint", "indexer"]) if (o(m[k]) && (o(m[k]) === o(t[k]) || o(m[k]) === o(t.faucet?.claim))) bad.push("mainnet " + k + " equals a testnet origin");
    }
    if (!/^\.\.\/v1\//.test(V1_EXPLORER_URL)) bad.push("V1_EXPLORER_URL does not point at /v1/");
    if (bad.length) { console.error("assemble-launch: Not a launch build: " + bad.join("; ")); process.exit(1); }' || exit 1
  [ -n "${SILT_GENESIS_FILE:-}" ] || fail "SILT_GENESIS_FILE is not set: give the signed mainnet-genesis.json (its .sig beside it). Not a launch build."
  SILT_GENESIS_FILE=$SILT_GENESIS_FILE node --input-type=module -e '
    import {readFileSync} from "node:fs";
    import {resolve} from "node:path";
    import {readSignedGenesis} from "./ops/set-mainnet-genesis.mjs";
    import {NETWORKS as N} from "./portal/config.mjs";
    const f = resolve(process.env.SILT_GENESIS_FILE);
    try {
      const g = readSignedGenesis({json: readFileSync(f), sig: readFileSync(f.replace(/\.json$/, "") + ".sig")});
      if (g.genesis !== N.mainnet.genesis) throw new Error("portal/config.mjs mainnet genesis " + N.mainnet.genesis + " is not the signed manifest\x27s " + g.genesis);
      console.log("genesis ok: signed manifest (sequence " + g.sequence + ") and portal/config.mjs agree on " + g.genesis);
    } catch (e) { console.error("assemble-launch: Not a launch build: " + e.message); process.exit(1); }' || exit 1
  grep -q 'LEGACY_RPC_BASE = "https://v1-rpc.siltnetwork.org"' "$work/v1src/chain/config.mjs" || fail "the v1 site (commit $v1commit) does not read the first chain from https://v1-rpc.siltnetwork.org yet. Not a launch build."
fi

# 1. the earlier portal and its shared files
sh ops/build-portal.sh "$work/old" >/dev/null
# 2. the portal-next release build (release-guard, tsc, vite build, version stamp), from the lockfile
( cd portal-next
  if [ "${ASSEMBLE_OFFLINE:-}" = 1 ]; then pnpm install --frozen-lockfile --ignore-scripts --offline; else pnpm install --frozen-lockfile --ignore-scripts; fi
  if [ "$mode" = launch ]; then SILT_RELEASE_NETWORKS=mainnet pnpm build; else pnpm build; fi ) >/dev/null
# 3. the first chain's explorer, built by its own script from its own clone
( cd "$work/v1src" && sh ops/build-static.sh "$work/v1out" ) >/dev/null

mkdir "$out"
cp -R portal-next/dist/. "$out/"
mkdir "$out/portal-old" "$out/v1"
cp -R "$work/old/portal-old/." "$out/portal-old/"
for d in chain vendor; do
  [ ! -e "$out/$d" ] || fail "$d collides with a portal-next file"
  cp -R "$work/old/$d" "$out/$d"
done
[ -e "$out/silt.svg" ] || cp "$work/old/silt.svg" "$out/silt.svg"
cp -R "$work/v1out/." "$out/v1/"
printf '%s\n' "$v1commit" > "$out/v1/version.txt"

# 4. the Content-Security-Policy of every page on this origin
rpc_host=$(node --input-type=module -e 'import {NETWORKS as N} from "./portal/config.mjs"; console.log(new URL(N.mainnet.endpoint ?? "https://none.invalid/").host)')
V1_CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://$rpc_host wss://$rpc_host https://v1-rpc.siltnetwork.org wss://v1-rpc.siltnetwork.org; object-src 'none'; base-uri 'none'"
if [ "$mode" = launch ]; then
  # The earlier portal ships the wildcard policy that is right for the testnet host; on siltapp.io it gets the mainnet list.
  python3 - "$out/portal-old/index.html" "$want_connect" <<'PY'
import sys
p, want = sys.argv[1], sys.argv[2]
s = open(p).read()
old = "connect-src 'self' wss: https:;"
if s.count(old) != 1: sys.exit("assemble-launch: portal-old CSP is not the expected one")
open(p, "w").write(s.replace(old, want))
PY
  # The first chain's explorer has no policy of its own (the production Caddy sends one as a header); give every page a meta policy too.
  python3 - "$out/v1" "$V1_CSP" <<'PY'
import sys, pathlib
root, csp = pathlib.Path(sys.argv[1]), sys.argv[2]
tag = '<meta http-equiv="Content-Security-Policy" content="%s">' % csp
for f in sorted(root.rglob("*.html")):
    s = f.read_text()
    if "Content-Security-Policy" in s: sys.exit("assemble-launch: %s already has a policy; check it by hand" % f)
    if "<head>" not in s: sys.exit("assemble-launch: %s has no <head>" % f)
    f.write_text(s.replace("<head>", "<head>\n  " + tag, 1))
PY
fi

# 5. checks
[ "$(cat "$out/version.txt")" = "$here" ] || fail "version.txt is not this commit"
[ "$(cat "$out/portal-old/version.txt")" = "$here" ] || fail "portal-old/version.txt is not this commit"
[ -f "$out/index.html" ] && [ -f "$out/portal-old/index.html" ] && [ -f "$out/v1/index.html" ] || fail "a page is missing"
# anything but plain files and folders, or any name starting with a dot, is refused
odd=$(find "$out" -mindepth 1 \( -type l -o ! \( -type f -o -type d \) -o -name '.*' \) -print | head -3)
[ -z "$odd" ] || fail "the folder holds a link, a special file or a dotfile: $odd"
# grep exits 1 for "no match" (fine) and 2 for an error (not fine)
grep_none() { rc=0; grep "$@" >/dev/null 2>&1 || rc=$?; [ "$rc" = 1 ] || fail "unexpected match or grep error ($rc) for: $*"; }
# the mock wallet may appear only in the earlier portal's app.mjs (it is gated there to local hosts)
rc=0; hits=$(grep -rlE 'installMockWallet' "$out" 2>/dev/null) || rc=$?
[ "$rc" -le 1 ] || fail "grep error while scanning for the mock wallet"
[ -z "$(printf '%s\n' "$hits" | grep -v "^$out/portal-old/app.mjs$" | grep -v '^$' || true)" ] || fail "mock wallet code in the build: $hits"
if [ "$mode" = launch ]; then
  grep_none -rlE "connect-src 'self' wss: https:" "$out/index.html" "$out/portal-old/index.html" "$out/v1"
  for f in index.html portal-old/index.html; do
    got=$(grep -o "connect-src [^;]*;" "$out/$f" | head -1)
    [ "$got" = "$want_connect" ] || fail "$f has CSP \"$got\", expected \"$want_connect\""
  done
  grep_none -rlE 'testnet-rpc|testnet\.siltapp|testnet-faucet' "$out/index.html" "$out/portal-old/index.html"
  for f in $(cd "$out/v1" && find . -name '*.html' | sort); do
    grep -q "Content-Security-Policy" "$out/v1/$f" || fail "v1/$f has no Content-Security-Policy"
  done
else
  printf 'This folder was built with --rehearsal (all networks allowed, no genesis check). Do not upload it to siltapp.io.\n' > "$out/REHEARSAL"
fi
# the checksum list: every file but the list itself (so a nested SHA256SUMS is still listed), and it must be complete
( cd "$out" && find . -type f ! -path ./SHA256SUMS | sed 's#^\./##' | sort > "$work/files" )
n=$(wc -l < "$work/files" | tr -d ' ')
( cd "$out" && while IFS= read -r f; do shasum -a 256 -- "$f"; done < "$work/files" > SHA256SUMS )
[ "$(wc -l < "$out/SHA256SUMS" | tr -d ' ')" = "$n" ] || fail "SHA256SUMS does not list every file"
mv "$out" "$final"
echo "launch assembly ($mode): $((n + 1)) files in $final (portal $here, v1 $v1commit)"
