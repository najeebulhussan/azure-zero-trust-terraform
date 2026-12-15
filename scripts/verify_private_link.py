"""Check service DNS and TLS from a workload VM. Read only the named output on stdin."""

import ipaddress
import json
import re
import socket
import ssl
import sys

PRIVATE = tuple(ipaddress.ip_network(s) for s in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))


def targets(config):
    registry, vault = config["registry"], config["vault"]
    if not isinstance(registry["data"], list) or not registry["data"]:
        raise ValueError("No registry data host was reported. Check ACR data endpoints.")
    for item, hosts, suffix in (
        (registry, [registry["login"], *registry["data"]], ".azurecr.io"),
        (vault, [vault["host"]], ".vault.azure.net"),
    ):
        subnet = ipaddress.IPv4Network(item["cidr"])
        if subnet.prefixlen != 28 or not any(subnet.subnet_of(net) for net in PRIVATE):
            raise ValueError(f"Unexpected endpoint subnet {subnet}")
        for host in hosts:
            if not re.fullmatch(r"[a-zA-Z0-9.-]+", host) or not host.lower().endswith(suffix):
                raise ValueError(f"Unexpected service hostname {host!r}")
            yield host, subnet


def resolve(host, subnet):
    answers = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ips = {ipaddress.ip_address(answer[4][0]) for answer in answers}
    if not ips or any(ip not in subnet for ip in ips):
        found = ", ".join(sorted(map(str, ips))) or "no records"
        raise ValueError(f"{host} returned {found}, expected only addresses in {subnet}")
    return sorted(ips)


def verify(config):
    # Validate all DNS answers before opening any TLS connection. Dial the exact
    # checked IP and keep the public service hostname for SNI and certificate checks.
    pairs = [(host, ip) for host, subnet in targets(config) for ip in resolve(host, subnet)]
    context = ssl.create_default_context()
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    for host, ip in pairs:
        with socket.create_connection((str(ip), 443), timeout=6) as conn:
            with context.wrap_socket(conn, server_hostname=host) as tls:
                print(f"OK  {host}  {ip}  {tls.version()}")


if __name__ == "__main__":
    try:
        verify(json.load(sys.stdin))
    except (KeyError, TypeError, OSError, ValueError) as error:
        sys.exit(f"Private Link check failed — {error}")
