#!/usr/bin/env python3
"""Package Amaro 1.1.11 as a read-only asset. Does not execute Wasm or JS."""
import argparse
import base64
import hashlib
import os
from pathlib import Path
import re
import shlex
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
BINARY = ROOT / "amaro.wasm"
WASM = "79c79a0be6c92c7d8a1968cb1a7bed88737755d38d2b47ddfe4da5e51796a4e9"
UPSTREAM = "5b0ab7d67ded7ebf38e62cca22e2f464c6ea9eb0deed7cab32fd9169efcf9286"


def verify(data, expected):
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Amaro 1.1.11 asset hash mismatch")
    return data


def prepare(output, upstream=None):
    if upstream:
        data = verify(upstream.read_bytes(), UPSTREAM)
        encoded = re.search(rb'var bytes = Buffer2.from\("([A-Za-z0-9+/=]+)"', data).group(1)
        BINARY.write_bytes(verify(base64.b64decode(encoded, validate=True), WASM))
    wasm = verify(BINARY.read_bytes(), WASM)
    output.mkdir(exist_ok=True, parents=True)
    # Use C string literals for toolchains without #embed or .incbin support.
    with tempfile.TemporaryDirectory(dir=output) as temp:
        tmp = Path(temp)
        with (tmp / "asset.c").open("w") as stream:
            stream.write("#include <stddef.h>\nstatic const unsigned char bytes[] =\n")
            escaped = [f"\\{n:03o}" for n in range(256)]
            for i in range(0, len(wasm), 256):
                stream.write('"' + ''.join(escaped[b] for b in wasm[i:i+256]) + '"\n')
            stream.write(";\nconst unsigned char *silkjs_amaro_bytes(size_t *n) {\n"
                         "  *n = sizeof(bytes)-1;\n  return bytes;\n}\n")
        cc = shlex.split(os.environ.get("CC", "cc"))
        ar = shlex.split(os.environ.get("AR", "ar"))
        subprocess.run([*cc, "-O2", "-fPIC", "-c", "asset.c", "-o", "asset.o"], cwd=tmp, check=True)
        subprocess.run([*ar, "rcs", "libsilkjs_amaro.a", "asset.o"], cwd=tmp, check=True)
        (tmp / "libsilkjs_amaro.a").replace(output / "libsilkjs_amaro.a")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT.parent / "build/native")
    parser.add_argument("--extract", type=Path, help="restore the Wasm payload from pinned Amaro index.js")
    args = parser.parse_args()
    prepare(args.out, args.extract)
