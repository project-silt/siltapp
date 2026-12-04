"""Build and atomically activate static files, or select an existing release."""
import argparse
from pathlib import Path
import os
import re
import shutil
import subprocess
import tempfile


def activate(root, existing):
    root = root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    current = root / "current"
    if current.exists() and not current.is_symlink():
        raise ValueError("The destination already contains a file or directory named current.")
    if existing is None:
        release = Path(tempfile.mkdtemp(prefix="release-", dir=root))
        try:
            subprocess.run(["sh", str(Path(__file__).resolve().parents[1] / "build-static.sh"),
                            str(release / "site")], check=True)
        except (OSError, subprocess.CalledProcessError):
            shutil.rmtree(release)
            raise
        release.chmod(0o755)
    else:
        if not re.fullmatch(r"release-[a-z0-9_]+", existing):
            raise ValueError("Choose a release directory printed by this command.")
        release = root / existing
        if release.is_symlink() or not (release / "site" / "index.html").is_file():
            raise ValueError("The selected release has no built website.")
    previous = os.readlink(current) if current.is_symlink() else None
    with tempfile.TemporaryDirectory(prefix=".activate-", dir=root) as stage:
        link = Path(stage) / "next"
        link.symlink_to(Path(release.name) / "site")
        link.replace(current)
    print("Active release", release.name)
    if previous:
        print("Previous release", Path(previous).parent.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site_root", type=Path)
    parser.add_argument("--use", metavar="RELEASE", help="Activate an already built release")
    args = parser.parse_args()
    try:
        activate(args.site_root, args.use)
    except ValueError as error:
        parser.error(str(error))
