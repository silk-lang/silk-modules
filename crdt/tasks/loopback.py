"""Verify protocol v1, concurrent clients and SQLite restart across backends."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
import argparse
import os
import socket
import sqlite3
import struct
import subprocess
import tempfile
import time

# Same Set(k, v) delta and document ID as sqlite_store/tests.silk.
DELTA = bytes.fromhex("01 01 02 00 01 04 09 01 02 01 6b 01 76 00 00")
PUSH = bytes.fromhex("01 05 02 01 02 01 02 01") + DELTA
PULL = bytes.fromhex("01 05 00 00")
ACK = bytes.fromhex("01 00")
HOST = "127.0.0.1"
ROOT = Path(__file__).resolve().parents[2]


def exchange(port, request):
    with socket.create_connection((HOST, port), timeout=10) as client:
        client.sendall(struct.pack("<Q", len(request)) + request)
        client.shutdown(socket.SHUT_WR)
        with client.makefile("rb") as stream:
            header = stream.read(8)
            if len(header) != 8:
                raise RuntimeError("truncated response header")
            length, = struct.unpack("<Q", header)
            if length > 268435456:
                raise RuntimeError("invalid response length")
            actual = stream.read(length)
            if len(actual) != length or stream.read(1):
                raise RuntimeError("response length differs from frame")
            return actual


@contextmanager
def serve(binary, database):
    with socket.socket() as sock:
        sock.bind((HOST, 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, CRDT_SERVER_PORT=str(port), CRDT_SERVER_DB=str(database))
    with subprocess.Popen([binary], env=env) as server:
        try:
            deadline = time.monotonic() + 30
            while server.poll() is None:
                try:
                    # An unrelated empty document checks the complete handshake.
                    if exchange(port, b"\x01\x07\0\0") != ACK:
                        raise RuntimeError("unexpected startup response")
                except ConnectionRefusedError:
                    if time.monotonic() >= deadline:
                        raise TimeoutError("server did not start")
                    time.sleep(.025)
                    continue
                yield port
                return
            raise RuntimeError(f"{binary} exited with {server.returncode}")
        finally:
            if server.poll() is None:
                server.terminate()
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()


def check_settings(binary, directory):
    for bad in ("", "0", "65536", "12x", "-1", "000001"):
        env = dict(os.environ, CRDT_SERVER_PORT=bad, CRDT_SERVER_DB=str(directory))
        result = subprocess.run([binary], env=env, capture_output=True, timeout=10)
        if result.returncode != 2 or b"CRDT_SERVER_PORT" not in result.stderr:
            raise RuntimeError(f"server accepted invalid port {bad!r}")
    env = dict(os.environ, CRDT_SERVER_PORT="7470", CRDT_SERVER_DB=str(directory))
    result = subprocess.run([binary], env=env, capture_output=True, timeout=10)
    if result.returncode != 1 or b"could not start" not in result.stderr:
        raise RuntimeError("server startup failure was not reported")


def concurrent(port, count=8):
    # Every actor starts from the same empty frontier. Their concurrent
    # packets must all survive, including a retry at the same delta ID.
    packets = []
    requests = []
    for actor in range(1, count + 1):
        packet = bytearray(DELTA)
        packet[2] = packet[8] = actor
        packet[12] = ord("a") + actor
        packets.append(bytes(packet))
        requests.append(bytes((1, 6, 2, 1, actor, 1, actor, 1)) + packet)
    with ThreadPoolExecutor(max_workers=count) as pool:
        replies = list(pool.map(lambda request: exchange(port, request), requests))
    if sorted(r[1] for r in replies) != list(range(count)):
        raise RuntimeError("missing concurrent acknowledgements")
    exchange(port, requests[0])
    out = exchange(port, b"\x01\x06\0\0")
    actual = [out[i:i + len(DELTA)] for i in range(2, len(out), len(DELTA))]
    if out[:2] != bytes((1, count)) or sorted(actual) != sorted(packets):
        raise RuntimeError("concurrent writers did not converge")
    return out


def rows(database):
    db = sqlite3.connect(database)
    try:
        log = db.execute("SELECT position,lamport,actor,bytes FROM crdt_deltas "
                         "WHERE doc=301 ORDER BY position").fetchall()
        snapshot = db.execute("SELECT deltas,bytes FROM crdt_snapshots WHERE doc=301").fetchone()
        if len(log) != 260 or snapshot is None or snapshot[0] != 256:
            raise RuntimeError("incomplete persisted document")
        return log, snapshot
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backend", choices=["direct", "llvm", "both"], default="both", nargs="?")
    parser.add_argument("--original", type=Path, default=os.environ.get("CRDT_ORIGINAL_SERVER"),
                        help="include an upstream Silk crdt-server in the restart rotation")
    args = parser.parse_args()
    backends = ["direct", "llvm"] if args.backend == "both" else [args.backend]
    servers = {name: ROOT / "build" / "crdt" / name / "crdt-server" for name in backends}
    clients = [ROOT / "build" / "crdt" / name / "crdt-interop" for name in backends]
    if args.original:
        servers["original"] = args.original.resolve()
    names = list(servers)
    baseline = None
    with tempfile.TemporaryDirectory() as work:
        for i, writer in enumerate(names):
            reader = names[(i + 1) % len(names)]
            path = Path(work) / (writer + ".db")
            check_settings(servers[writer], work)
            with serve(servers[writer], path) as port:
                if exchange(port, PUSH) != ACK:
                    raise RuntimeError("incorrect initial acknowledgement")
                expected = concurrent(port)
                subprocess.run([clients[i % len(clients)], str(port), "seed"], check=True, timeout=45)
            with serve(servers[reader], path) as port:
                if exchange(port, PULL) != b"\x01\x01" + DELTA:
                    raise RuntimeError("persisted packet differs after restart")
                if exchange(port, b"\x01\x06\0\0") != expected:
                    raise RuntimeError("persisted arrival order differs after restart")
                subprocess.run([clients[(i+1) % len(clients)], str(port), "branch"], check=True, timeout=45)
            with serve(servers[writer], path) as port:
                subprocess.run([clients[i % len(clients)], str(port), "verify"], check=True, timeout=45)
            saved = rows(path)
            if baseline is not None and saved != baseline:
                raise RuntimeError(f"{writer} produced different log or snapshot bytes")
            baseline = saved
            print(f"{writer} -> {reader} -> {writer} passed, 260 deltas and 256-delta snapshot")


if __name__ == "__main__":
    main()
