"""Render candidates for the existing dedicated public relay, without modifying it."""
import argparse
from pathlib import Path
import ipaddress

PRIVATE = tuple(ipaddress.ip_network(s) for s in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))

def render(old, vpc):
    ip = ipaddress.IPv4Address(vpc)
    if not any(ip in net for net in PRIVATE):
        raise ValueError("Set the observer's RFC1918 VPC IPv4.")
    # Deliberately reject unfamiliar deployments and produce a reviewable diff.
    template = """listen rpc_tls
    bind 0.0.0.0:443
    server tunnel 127.0.0.1:18443
"""
    founder = """listen native_peer
    bind 0.0.0.0:30333
    server tunnel 127.0.0.1:13033
"""
    if old.count(template) != 1 or old.count(founder) != 1:
        raise ValueError("Live relay differs from the shipped two TCP listener stanzas; inspect before changing it.")
    revised = old.replace(template,template.replace("tunnel 127.0.0.1:18443",f"cloud {ip}:8443"))
    acme = Path(__file__).with_name("acme.cfg.in").read_text().replace("@VPC@",str(ip))
    return acme,revised

if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("current",type=Path)
    parser.add_argument("cloud_vpc")
    parser.add_argument("output",type=Path,help="a fresh directory for candidate configs")
    a=parser.parse_args()
    original=a.current.read_text()
    acme,rpc=render(original,a.cloud_vpc)
    a.output.mkdir(mode=0o700,exist_ok=False)
    for name,body in [("rpc-acme.cfg",acme),("relay-before.cfg",original),("relay-after.cfg",rpc)]:
        (a.output/name).write_text(body)
