"""Verify the SQLite server protocol and persistence across restarts."""
from pathlib import Path
import argparse
import os
import socket
import struct
import subprocess
import tempfile
import time

# Same Set(k, v) delta and document ID as sqlite_store/tests.vel.
DELTA = bytes.fromhex("01 01 02 00 01 04 09 01 02 01 6b 01 76 00 00")
PUSH = bytes.fromhex("01 05 02 01 02 01 02 01") + DELTA
PULL = bytes.fromhex("01 05 00 00")
HOST = "127.0.0.1"
ROOT = Path(__file__).resolve().parents[2]


def frame(payload):
    return struct.pack("<Q", len(payload)) + payload


def exchange(backend, database, request, expected):
    binary = ROOT / "build" / "crdt" / backend / "crdt-server"
    with socket.socket() as sock:
        sock.bind((HOST, 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, CRDT_SERVER_PORT=str(port), CRDT_SERVER_DB=str(database))
    with subprocess.Popen([binary], env=env) as server:
        try:
            deadline = time.monotonic() + 10
            while server.poll() is None:
                try:
                    client = socket.create_connection((HOST, port), timeout=5)
                except ConnectionRefusedError:
                    if time.monotonic() >= deadline:
                        raise TimeoutError("server did not start")
                    time.sleep(.025)
                    continue
                with client:
                    client.sendall(frame(request))
                    client.shutdown(socket.SHUT_WR)
                    with client.makefile("rb") as stream:
                        actual = stream.read(len(expected) + 8)
                    if actual != frame(expected):
                        raise RuntimeError(f"{backend} returned {actual.hex()}")
                return
            raise RuntimeError(f"{backend} server exited with {server.returncode}")
        finally:
            if server.poll() is None:
                server.terminate()
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backend", choices=["direct", "llvm", "both"], default="both", nargs="?")
    selection = parser.parse_args().backend
    backends = ["direct", "llvm"] if selection == "both" else [selection]
    with tempfile.TemporaryDirectory() as work:
        for i, writer in enumerate(backends):
            reader = backends[(i + 1) % len(backends)]
            path = Path(work) / (writer + ".db")
            exchange(writer, path, PUSH, b"\x01\0")
            exchange(reader, path, PULL, b"\x01\x01" + DELTA)
            print(f"{writer} write -> {reader} restart and replay passed")
