# Stage the public relay routes

These steps apply to the dedicated relay with the original founder tunnel. Keep normal traffic on the founder through cloud synchronization. Keep the founder tunnel online throughout the rollback window. The new observer connects to the founder's original peer on 30333 and publishes a separate cloud peer on 30334. Preserve DNS, SSH and the founder's peer identity.

On the relay, as root, run the renderer from a reviewed checkout with the actual private VPC or inter-host tunnel address of the new observer in `CLOUD_VPC`. Save the staging directory outside the clone. The renderer only creates files in a fresh directory. Review the diff. It should change precisely the `rpc_tls` backend line. Check that the firewall permits the relay to reach the specified private address on 8080 and 8443. Confirm nothing else listens on this relay's public port 80. The cloud website uses port 80 on the **other host**.

```sh
STAGE=/root/silt-relay-candidate
python3 ops/cloud/relay/prepare.py /etc/silt-relay/relay.cfg "$CLOUD_VPC" "$STAGE"
diff -u "$STAGE/relay-before.cfg" "$STAGE/relay-after.cfg"
haproxy -c -f "$STAGE/rpc-acme.cfg"
haproxy -c -f "$STAGE/relay-after.cfg"
ss -lnt
```

## Enable the certificate challenge

Open public TCP 80 on the relay for the ACME verifier. Install a separate, narrowly routed service for HTTP-01. Port 443 continues to forward encrypted connections to the founder. The existing 30333 peer listener keeps running. The challenge service allows GET requests for a single challenge path on the configured RPC hostname. It returns 403 for unrelated requests. It forwards approved requests only when Certbot is listening privately on the observer.

```sh
install -m 0644 "$STAGE/rpc-acme.cfg" /etc/silt-relay/rpc-acme.cfg
install -m 0644 ops/cloud/relay/silt-acme-route.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now silt-acme-route
```

Use the cloud runbook to perform the staging and production certificate requests. Run its parity checks and test TLS through the private VPC with the public hostname while public traffic still goes to the founder. Never copy the founder's TLS private key. Keep the HTTP-01 route active for renewal.

## Promote or roll back the RPC endpoint

The original relay service has no reload command. Replacing its config requires a restart that can briefly disconnect existing RPC and native peer TCP sessions. Its listeners keep their addresses and the founder peer's ID stays the same. Schedule that short interruption, observe client reconnects, and confirm the new native cloud peer is independently dialable first. Take a fresh copy of the live config and confirm it still matches the staged input. The staging files contain public routing information.

```sh
cmp "$STAGE/relay-before.cfg" /etc/silt-relay/relay.cfg
install -m 0644 "$STAGE/relay-after.cfg" /etc/silt-relay/.relay.cfg.new
mv /etc/silt-relay/.relay.cfg.new /etc/silt-relay/relay.cfg
systemctl restart silt-relay
systemctl is-active silt-relay silt-acme-route
```

Run the public browser, WebSocket, history and independent peer checks in the [observer guide](../README.md). If the RPC checks or client reconnects fail, restore the saved upstream. The certificate route can remain in place during rollback.

```sh
haproxy -c -f "$STAGE/relay-before.cfg"
install -m 0644 "$STAGE/relay-before.cfg" /etc/silt-relay/.relay.cfg.new
mv /etc/silt-relay/.relay.cfg.new /etc/silt-relay/relay.cfg
systemctl restart silt-relay
```

Check TLS and peer reachability again after rollback. The existing founder's TLS-ALPN-01 renewal on 443 continues while 443 points there. Once traffic has permanently moved, retire the old RPC certificate renewal after the rollback window. The older founder peer may still be required by clients that know only its address.
