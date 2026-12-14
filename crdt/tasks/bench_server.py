"""Measure server process CPU with four concurrent v1 writers on loopback."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import os
import resource
import sqlite3
import statistics
import tempfile

from loopback import ACK, ROOT, exchange, serve


def varint(number):
    data = bytearray()
    while number >= 128:
        data.append((number & 127) | 128)
        number >>= 7
    data.append(number)
    return bytes(data)


def requests(actor, count):
    # Independent documents exercise per-document cursor updates. Each new
    # value retires the actor's preceding value and names its causal parent.
    parent = b"\0"
    history = bytearray()
    packets = []
    for index in range(1, count + 1):
        key = varint(index) + varint(actor)
        delta = (b"\x01" + key + parent + b"\x01\x04\x09" + key +
                 b"\x01k\x01v\0" + parent)
        history.extend(delta)
        packets.append(b"\x01" + varint(actor) + b"\x01" + key + b"\x01" + delta)
        parent = b"\x01" + key
    return actor, packets, b"\x01" + varint(count) + history


def play(port, script):
    actor, packets, history = script
    for packet in packets:
        if exchange(port, packet) != ACK:
            raise RuntimeError(f"actor {actor} update rejected")
    if exchange(port, b"\x01" + varint(actor) + b"\0\0") != history:
        raise RuntimeError(f"actor {actor} replay differs")


def process_cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def measure(binary, scripts):
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / "bench.db"
        start = process_cpu()
        with serve(binary, path) as port:
            with ThreadPoolExecutor(max_workers=len(scripts)) as pool:
                results = [pool.submit(play, port, script) for script in scripts]
                for result in results:
                    result.result()
        elapsed = process_cpu() - start
        db = sqlite3.connect(path)
        try:
            rows = db.execute("SELECT COUNT(*) FROM crdt_deltas").fetchone()[0]
        finally:
            db.close()
        if rows != sum(len(s[1]) for s in scripts):
            raise RuntimeError("incorrect number of durable deltas")
        return 1e6 * elapsed / rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--silk", type=Path, default=os.environ.get("CRDT_SILK_SERVER"))
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--count", type=int, default=128)
    args = parser.parse_args()
    if args.rounds < 1 or args.count < 1:
        parser.error("rounds and count must be positive")
    servers = {name: ROOT / "build" / "crdt" / name / "crdt-server"
               for name in ("direct", "llvm")}
    if args.silk:
        servers["silk"] = args.silk.resolve()
    scripts = [requests(actor, args.count) for actor in range(20, 24)]
    samples = {name: [] for name in servers}
    order = list(servers)
    for index in range(args.rounds + 1):
        for name in order:
            value = measure(servers[name], scripts)
            if index:
                samples[name].append(value)
        order = order[1:] + order[:1]
    for name, values in samples.items():
        print(f"{name}, median of {len(values)}, {4*args.count} edits per run, "
              f"{statistics.median(values):.2f} µs server CPU per edit")


if __name__ == "__main__":
    main()
