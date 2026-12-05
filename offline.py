"""Build a portable HTML copy of Siltapp with its recorded order book."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent


def inline(html, tag, replacement):
    if html.count(tag) != 1:
        raise ValueError(f"Expected one asset reference: {tag}")
    return html.replace(tag, replacement)


def build(esbuild, recorded_subnet=None):
    html = (ROOT / "index.html").read_text()
    icon = "data:image/svg+xml;base64," + base64.b64encode((ROOT / "silt.svg").read_bytes()).decode("ascii")
    html = html.replace('"./silt.svg"', '"' + icon + '"')
    html = inline(html, '<script src="./theme.js"></script>',
                  "<script>" + (ROOT / "theme.js").read_text() + "</script>")
    for name in ("style.css", "market.css"):
        html = inline(html, f'<link rel="stylesheet" href="./{name}">',
                      "<style>" + (ROOT / name).read_text() + "</style>")
    result = subprocess.run([esbuild, "app.mjs", "--bundle", "--format=esm",
                             "--target=es2022", "--legal-comments=inline"], cwd=ROOT,
                            capture_output=True, text=True, check=True)
    snapshot = json.loads((ROOT / "snapshot.json").read_text())
    embedded = json.dumps(snapshot, ensure_ascii=True, separators=(",", ":")).replace("<", "\\u003c")
    record = json.loads((ROOT / "evidence" / "stocktensor.json").read_text())
    entry = ""
    if recorded_subnet:
        available = {f"SN{record['netuid']}"}
        if "quietSubnet" in record:
            available.add(f"SN{record['quietSubnet']['netuid']}")
        if recorded_subnet not in available or not re.fullmatch(r"SN[1-9][0-9]{0,19}", recorded_subnet):
            raise ValueError("Choose a subnet ID from the embedded recording.")
        entry = f' data-subnet="{recorded_subnet}"'
    evidence = json.dumps(record, ensure_ascii=True, separators=(",", ":")).replace("<", "\\u003c")
    script = re.sub(r"</script", lambda _: "<\\/script", result.stdout, flags=re.IGNORECASE)
    return inline(html, '<script type="module" src="./app.mjs"></script>',
                  '<script type="application/json" id="embedded-silt-snapshot">' + embedded +
                   '</script>\n  <script type="application/json" id="embedded-subnet-evidence"' + entry + '>' + evidence +
                  '</script>\n  <script type="module">' + script + "</script>")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--esbuild", default="esbuild", help="esbuild executable on PATH or absolute path")
    parser.add_argument("--recorded-subnet", help="Open this recorded subnet on first use, for example SN1")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(build(args.esbuild, args.recorded_subnet), encoding="utf-8")
    print(args.output)
