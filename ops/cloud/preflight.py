"""Verify the staged archive inputs and optionally create its first libp2p identity."""
import argparse
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import platform
import re
import subprocess

SPEC_SHA256 = "39d5a1a2cc7bbf0c27b4b3ac5940b21222399ed8b44032ab8e70d9381a6622a3"
UID = 10001


def require(condition, why):
    if not condition:
        raise ValueError(why)


def native_image(env, arch):
    image = os.environ[env]
    require(re.fullmatch(r"sha256:[a-f0-9]{64}", image), f"{env} must be an immutable local image ID.")
    data = json.loads(subprocess.check_output(["docker", "image", "inspect", image]))[0]
    require(data["Id"] == image and data["Os"] == "linux" and data["Architecture"] == arch,
            f"{env} is not a native Linux {arch} image.")


def prepare_identity(directory, initialize):
    require(directory.is_dir() and directory.is_absolute() and not directory.is_symlink(),
            "Choose an existing absolute observer data directory.")
    info = directory.stat()
    require(info.st_uid == UID and info.st_mode & 0o077 == 0,
            "The private data directory must belong to uid 10001 with mode 0700.")
    key = directory / "cloud-peer.key"
    if not key.exists() and initialize:
        require(not any(directory.iterdir()), "Restore the original peer identity for an existing database.")
        fd = os.open(key, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "wb") as writer:
            os.fchown(writer.fileno(), UID, UID)
            writer.write(os.urandom(32))
            writer.flush()
            os.fsync(writer.fileno())
    require(key.is_file() and not key.is_symlink(), "First start needs --init-peer in an empty directory.")
    info = key.stat()
    require(info.st_size == 32 and info.st_uid == UID and info.st_mode & 0o077 == 0,
            "Check the private persistent libp2p identity file.")


def check(init_peer=False):
    arch = {"aarch64": "arm64", "x86_64": "amd64"}.get(platform.machine())
    require(platform.system() == "Linux" and arch, "Run on the target native Linux host.")
    for env in ("SILT_NODE_IMAGE", "SILT_HISTORY_IMAGE"):
        native_image(env, arch)
    spec = Path(os.environ["SILT_RAW_SPEC"])
    require(spec.is_absolute() and spec.is_file(), "Supply the verified founding raw spec's absolute path.")
    require(hashlib.sha256(spec.read_bytes()).hexdigest() == SPEC_SHA256, "Raw specification hash mismatch.")
    addr = re.fullmatch(r"/(ip4|dns4)/([^/]+)/tcp/30334", os.environ["SILT_PUBLIC_PEER"])
    require(addr, "Publish this host's native IPv4 address or DNS name on TCP 30334.")
    if addr[1] == "ip4":
        ip = ipaddress.IPv4Address(addr[2])
        require(ip.is_global and not ip.is_multicast, "Use the cloud host's public IPv4.")
    else:
        require(re.fullmatch(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", addr[2])
                and addr[2] != "boot.siltnetwork.org", "Supply a distinct public DNS name for this peer.")
    prepare_identity(Path(os.environ["SILT_OBSERVER_DATA"]), init_peer)
    print("Native images, founding specification and persistent cloud peer identity verified.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--init-peer", action="store_true", help="initialize only an empty operator-owned directory")
    try:
        check(parser.parse_args().init_peer)
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"{exc}\n")
