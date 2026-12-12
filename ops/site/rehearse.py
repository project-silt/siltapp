"""Verify the mainnet site, localnet demo and www redirect with a temporary private CA on an isolated Docker network."""
import argparse
import hashlib
from contextlib import closing
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import secrets
import socket
import ssl
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
PROBE_IMAGE = "python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64"
HOST = "siltapp.io"
DEMO = "localnet." + HOST


def request(host, path="/", *, tls=True, method="GET"):
    sock = socket.create_connection(("127.0.0.1", 443 if tls else 80), timeout=8)
    fingerprint = None
    if tls:
        context = ssl.create_default_context(cafile="/public-ca.crt")
        sock = context.wrap_socket(sock, server_hostname=host)
        fingerprint = hashlib.sha256(sock.getpeercert(binary_form=True)).hexdigest()
    with sock:
        with closing(HTTPConnection(host)) as connection:
            connection.sock = sock
            connection.request(method, path, headers={"Host": host})
            response = connection.getresponse()
            return response.status, response.headers, response.read(), fingerprint


def probe(main_digest, demo_digest, evidence_digest):
    fingerprints = []
    for host, digest in ((HOST, main_digest), (DEMO, demo_digest)):
        # Docker Desktop can briefly retain the previous symlink in a file-sharing cache.
        deadline = time.monotonic() + 8
        while True:
            status, headers, body, fingerprint = request(host)
            received = hashlib.sha256(body).hexdigest()
            if status == 200 and received == digest:
                break
            assert time.monotonic() < deadline, (host, status, received, digest)
            time.sleep(0.15)
        assert main_digest != demo_digest
        assert request(host, "/index.html")[2] == body
        title = "Siltapp · Mainnet explorer" if host == HOST else "Silt Localnet · Recorded demos"
        assert f"<title>{title}</title>".encode() in body
        assert f'<meta property="og:title" content="{title}">'.encode() in body
        fingerprints.append(fingerprint)
        assert headers["X-Content-Type-Options"] == "nosniff"
        assert headers["Cache-Control"] == "no-cache"
        assert headers["Referrer-Policy"] == "no-referrer"
        policy = {directive.strip() for directive in headers["Content-Security-Policy"].split(";")}
        assert "frame-ancestors 'none'" in policy
        expected_connect = "connect-src 'self'"
        if host == HOST:
            expected_connect += " https://rpc.siltnetwork.org wss://rpc.siltnetwork.org https://v1-rpc.siltnetwork.org wss://v1-rpc.siltnetwork.org"
        assert expected_connect in policy
        for module in ("/app.mjs", "/site.mjs"):
            status, headers, _, _ = request(host, module)
            assert status == 200 and "javascript" in headers["Content-Type"], (host, module)
        for path in ("/ops/site/Caddyfile", "/history/v1/status", "/not-a-website-file"):
            assert request(host, path)[0] == 404, (host, path)
        assert request(host, method="POST")[0] == 405
    for path in ("/snapshot.json", "/evidence/stocktensor.json?download=1"):
        status, headers, _, _ = request(HOST, path)
        assert status == 302 and headers["Location"] == "https://" + DEMO + path
    status, _, evidence, _ = request(DEMO, "/evidence/stocktensor.json")
    assert status == 200 and hashlib.sha256(evidence).hexdigest() == evidence_digest
    status, _, snapshot, _ = request(DEMO, "/snapshot.json")
    assert status == 200 and json.loads(snapshot)["source"] == "recorded"
    path = "/index.html?test=1"
    for name, tls, target in ((HOST, False, HOST), (DEMO, False, DEMO), ("www." + HOST, True, HOST)):
        status, headers, _, _ = request(name, path, tls=tls)
        assert status in (301, 308) and headers["Location"] == "https://" + target + path
    return " ".join(fingerprints)


def command(args, **kwargs):
    return subprocess.run(args, text=True, check=True, **kwargs)


def rehearse(tmp):
    root = tmp / "web"
    rel = [sys.executable, str(HERE / "release.py"), str(root)]
    command(rel)
    first = root.joinpath("current").readlink().parts[0]
    config = (HERE / "Caddyfile").read_text()
    issuer = "\tcert_issuer acme {\n\t\tdir https://acme-v02.api.letsencrypt.org/directory\n\t}"
    assert config.count(issuer) == 1
    config = config.replace(issuer, "\tcert_issuer internal\n\tskip_install_trust")
    (tmp / "Caddyfile").write_text(config)
    override = tmp / "compose.yaml"
    override.write_text("""services:
  website:
    ports: !override []
    volumes:
      - type: bind
        source: %s
        target: /etc/caddy/Caddyfile
        read_only: true
networks:
  default:
    internal: true
""" % json.dumps(str(tmp / "Caddyfile")))
    compose = ["docker", "compose", "-p", "siltapp-web-check-" + secrets.token_hex(6),
               "-f", str(HERE / "compose.yaml"), "-f", str(override)]
    env = dict(os.environ, SILTAPP_PUBLIC_IPV4="127.0.0.1", SILTAPP_SITE_ROOT=str(root))
    spec = json.loads(command(compose + ["config", "--format", "json"], env=env, capture_output=True).stdout)
    site = spec["services"]["website"]
    command(["docker", "run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL",
             "--tmpfs", "/data", "--tmpfs", "/config", "-v", str(HERE / "Caddyfile") + ":/etc/caddy/Caddyfile:ro",
             site["image"], "caddy", "validate", "--config", "/etc/caddy/Caddyfile"])
    assert not site.get("ports") and site["read_only"] and spec["networks"]["default"]["internal"]
    assert set(v["target"] for v in site["volumes"]) == {"/srv", "/etc/caddy/Caddyfile", "/data", "/config"}
    assert all(v["read_only"] for v in site["volumes"] if v["type"] == "bind")
    try:
        command(compose + ["up", "-d"], env=env)
        cid = command(compose + ["ps", "-q", "website"], env=env, capture_output=True).stdout.strip()
        public_ca = tmp / "ca.crt"
        for attempt in range(30):
            copy = subprocess.run(["docker", "cp", cid + ":/data/caddy/pki/authorities/local/root.crt",
                                   str(public_ca)], capture_output=True)
            if copy.returncode == 0:
                break
            time.sleep(0.3)
        else:
            raise RuntimeError("The isolated site did not create its temporary public CA.")
        def check():
            digests = [hashlib.sha256((root / "current" / path).read_bytes()).hexdigest()
                       for path in ("index.html", "localnet.html", "evidence/stocktensor.json")]
            result = command(["docker", "run", "--rm", "--network", "container:" + cid,
                              "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
                              "-v", str(public_ca) + ":/public-ca.crt:ro",
                              "-v", str(Path(__file__).resolve()) + ":/check.py:ro",
                              PROBE_IMAGE, "python3", "/check.py", "--probe", *digests], capture_output=True)
            return result.stdout.strip()

        fingerprint = check()
        command(rel)
        with (root / "current" / "index.html").open("a") as changed:
            changed.write("\n<!-- local rehearsal -->\n")
        assert check() == fingerprint
        command(rel + ["--use", first])
        command(compose + ["restart", "website"], env=env)
        assert check() == fingerprint
        print("Verified mainnet and localnet HTTPS, origin policies, redirects, recordings, release rollback and certificate persistence.")
    except subprocess.CalledProcessError as error:
        if error.stderr:
            print(error.stderr, file=sys.stderr)
        command(compose + ["logs", "--tail", "15", "website"], env=env)
        raise
    finally:
        command(compose + ["down", "--volumes"], env=env)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probe", nargs=3, metavar=("MAIN_SHA256", "DEMO_SHA256", "RECORDING_SHA256"), help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.probe:
        print(probe(*args.probe))
    else:
        with tempfile.TemporaryDirectory(prefix="siltapp-https-check-") as temp:
            rehearse(Path(temp).resolve())
