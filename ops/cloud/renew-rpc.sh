#!/bin/sh
# Certbot deploy hook on the cloud observer.
set -eu
test "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/rpc.siltnetwork.org || exit 0
umask 077
dir=/etc/silt-rpc
install -d -m 0700 "$dir"
candidate=$(mktemp "$dir/.identity.XXXXXXXX")
config=$(mktemp "$dir/.validate.XXXXXXXX")
trap 'rm -f "$candidate" "$config"' EXIT HUP INT TERM
openssl verify -verify_hostname rpc.siltnetwork.org -untrusted "$RENEWED_LINEAGE/chain.pem" "$RENEWED_LINEAGE/cert.pem"
cat "$RENEWED_LINEAGE/fullchain.pem" "$RENEWED_LINEAGE/privkey.pem" > "$candidate"
sed "s|$dir/identity.pem|$candidate|" "$dir/gateway.cfg" > "$config"
if test -x /usr/local/sbin/silt-rpc-container; then
    /usr/local/sbin/silt-rpc-container check "$config"
else
    haproxy -c -f "$config"
fi
mv -f "$candidate" "$dir/identity.pem"
if systemctl is-active --quiet silt-rpc; then systemctl reload silt-rpc; fi
