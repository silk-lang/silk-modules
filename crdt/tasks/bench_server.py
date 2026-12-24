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


def contested(count):
    # Four independent actor chains target the same key on the same document.
    # A barrier advances everyone's advertised frontier once all four packets
    # are durable. During a wave a writer may see any prefix of its peers.
    actors = range(20, 24)
    prefix = b"\x01" + varint(301)
    waves = []
    for index in range(1, count + 1):
        wave = []
        for actor in actors:
            key = varint(index) + varint(actor)
            prev = varint(index-1) + varint(actor)
            parent = b"\x01" + prev if index > 1 else b"\0"
            tips = [varint(index-1) + varint(peer) for peer in actors
                    if index > 1 and actor != peer] + [key]
            delta = (b"\x01" + key + parent + b"\x01\x04\x09" + key +
                     b"\x01k\x01" + bytes([actor]) + b"\0" + parent)
            request = prefix + varint(len(tips)) + b"".join(tips) + b"\x01" + delta
            wave.append((request, delta))
        waves.append(wave)
    return waves


def play_contested(port, pool, waves):
    history = []
    for wave in waves:
        submitted = [(pool.submit(exchange, port, request), delta) for request, delta in wave]
        replies = [(future.result(), delta) for future, delta in submitted]
        prefix = bytearray()
        for i, (reply, delta) in enumerate(sorted(replies, key=lambda pair: len(pair[0]))):
            if reply != b"\x01" + varint(i) + prefix:
                raise RuntimeError("concurrent acknowledgement lost a peer edit")
            history.append(delta)
            prefix.extend(delta)
    response = exchange(port, b"\x01" + varint(301) + b"\0\0")
    if response != b"\x01" + varint(len(history)) + b"".join(history):
        raise RuntimeError("contended replay differs from acknowledgement order")
    return history


def process_cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def measure(binary, scripts, waves):
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / "bench.db"
        start = process_cpu()
        with serve(binary, path) as port:
            with ThreadPoolExecutor(max_workers=len(scripts)) as pool:
                if waves:
                    history = play_contested(port, pool, waves)
                else:
                    results = [pool.submit(play, port, script) for script in scripts]
                    for result in results:
                        result.result()
        elapsed = process_cpu() - start
        db = sqlite3.connect(path)
        try:
            rows = db.execute("SELECT COUNT(*) FROM crdt_deltas").fetchone()[0]
            if waves:
                saved = db.execute("SELECT position, bytes FROM crdt_deltas "
                                   "WHERE doc=301 ORDER BY position")
                if list(saved) != list(enumerate(history)):
                    raise RuntimeError("contended durable log differs from delivered deltas")
        finally:
            db.close()
        if rows != sum(len(s[1]) for s in scripts):
            raise RuntimeError("incorrect number of durable deltas")
        return 1e6 * elapsed / rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original", type=Path, default=os.environ.get("CRDT_ORIGINAL_SERVER"))
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--count", type=int, default=128)
    parser.add_argument("--shared", action="store_true",
                        help="barrier-synchronized writes to one key in a single document")
    args = parser.parse_args()
    if args.rounds < 1 or args.count < 1:
        parser.error("rounds and count must be positive")
    servers = {name: ROOT / "build" / "crdt" / name / "crdt-server"
               for name in ("direct", "llvm")}
    if args.original:
        servers["original"] = args.original.resolve()
    scripts = [requests(actor, args.count) for actor in range(20, 24)]
    waves = contested(args.count) if args.shared else None
    samples = {name: [] for name in servers}
    order = list(servers)
    for index in range(args.rounds + 1):
        for name in order:
            value = measure(servers[name], scripts, waves)
            if index:
                samples[name].append(value)
        order = order[1:] + order[:1]
    for name, values in samples.items():
        scenario = "shared" if args.shared else "separate"
        print(f"{name}, {scenario}, median of {len(values)}, {4*args.count} edits per run, "
              f"{statistics.median(values):.2f} µs server CPU per edit")


if __name__ == "__main__":
    main()
