#!/bin/sh
# Ubuntu hosts use pinned Linux-native OpenSSL from the official multi-arch image.
set -eu
image=haproxy:lts-trixie@sha256:39bdd1c7c84c0ecdf74a3c72163195d2debbb6aeb0518059cb9bd88763fa38ac
dir=/etc/silt-rpc
case "$1" in
  pull) exec docker pull "$image" ;;
  check)
    case "$2" in "$dir/gateway.cfg"|"$dir"/.validate.*) ;; *) exit 2 ;; esac
    exec docker run --rm --pull never --network none --user 0:0 --read-only \
      --cap-drop ALL --security-opt no-new-privileges=true \
      --mount "type=bind,src=$dir,dst=$dir,readonly" --entrypoint haproxy "$image" -c -f "$2" ;;
  start)
    exec docker run --rm --pull never --network host --user 0:0 --read-only \
      --cap-drop ALL --cap-add SETUID --cap-add SETGID --security-opt no-new-privileges=true \
      --name silt-rpc-gateway --mount "type=bind,src=$dir,dst=$dir,readonly" \
      --entrypoint haproxy "$image" -W -db -f "$dir/gateway.cfg" ;;
  reload)
    "$0" check "$dir/gateway.cfg"
    exec docker kill --signal USR2 silt-rpc-gateway ;;
  *) echo "usage: $0 pull|check CONFIG|start|reload" >&2; exit 2 ;;
esac
