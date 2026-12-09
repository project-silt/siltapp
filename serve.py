"""Serve the Siltapp market viewer and a selected public snapshot on loopback."""
import argparse
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
FILES = {
    "/": ("index.html", "text/html"),
    "/index.html": ("index.html", "text/html"),
    "/site.mjs": ("site.mjs", "text/javascript"),
    "/theme.js": ("theme.js", "text/javascript"),
    "/style.css": ("style.css", "text/css"),
    "/market.css": ("market.css", "text/css"),
    "/silt.svg": ("silt.svg", "image/svg+xml"),
    "/app.mjs": ("app.mjs", "text/javascript"),
    "/block-clock.mjs": ("block-clock.mjs", "text/javascript"),
    "/subnet-read.mjs": ("subnet-read.mjs", "text/javascript"),
    "/subnet-ui.mjs": ("subnet-ui.mjs", "text/javascript"),
    "/evidence/stocktensor.json": ("evidence/stocktensor.json", "application/json"),
    "/live.mjs": ("live.mjs", "text/javascript"),
    "/chain/config.mjs": ("chain/config.mjs", "text/javascript"),
    "/chain/index.mjs": ("chain/index.mjs", "text/javascript"),
    "/chain/legacy.mjs": ("chain/legacy.mjs", "text/javascript"),
    "/chain/milestones.mjs": ("chain/milestones.mjs", "text/javascript"),
    "/chain/v2.mjs": ("chain/v2.mjs", "text/javascript"),
    "/history-ui.mjs": ("history-ui.mjs", "text/javascript"),
    "/wallet-bridge.mjs": ("wallet-bridge.mjs", "text/javascript"),
    "/data.mjs": ("data.mjs", "text/javascript"),
    "/vendor/address.mjs": ("vendor/address.mjs", "text/javascript"),
    "/vendor/wallet-network.mjs": ("vendor/wallet-network.mjs", "text/javascript"),
    "/snapshot.json": ("snapshot.json", "application/json"),
    "/selected-snapshot.json": ("selected-snapshot.json", "application/json"),
}


class Viewer(BaseHTTPRequestHandler):
    def __init__(self, *args, snapshot, **kwargs):
        self.snapshot = snapshot
        super().__init__(*args, **kwargs)

    def do_GET(self):
        self.serve(send_body=True)

    def do_HEAD(self):
        self.serve(send_body=False)

    def serve(self, send_body):
        host = self.headers.get("Host", "").split(":")[0].lower()
        if host not in ("127.0.0.1", "localhost"):
            self.send_error(403)
            return
        item = FILES.get(urlsplit(self.path).path)
        if item is None:
            self.send_error(404)
            return
        filename, content_type = item
        custom = self.snapshot.resolve() != (ROOT / "snapshot.json").resolve()
        if filename == "selected-snapshot.json" and not custom:
            self.send_error(404)
            return
        path = self.snapshot if filename == "selected-snapshot.json" else ROOT / filename
        try:
            body = path.read_bytes()
            if custom and filename == "index.html":
                body = body.replace(b'<html lang="en">', b'<html lang="en" data-server-snapshot>', 1)
        except OSError:
            self.send_error(503, "Viewer file unavailable")
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        if send_body:
            self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8794)
    parser.add_argument("--snapshot", type=Path, default=ROOT / "snapshot.json")
    args = parser.parse_args()
    if not args.snapshot.is_file():
        parser.error("Choose an existing market snapshot")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Viewer, snapshot=args.snapshot))
    except OSError as err:
        parser.exit(1, f"Cannot start the local viewer: {err}\n")
    with server:
        print(f"Siltapp is at http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
