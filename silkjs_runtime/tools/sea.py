#!/usr/bin/env python3
"""Attach a Silk SilkJS application blob to a Linux runtime."""
import argparse
import json
import shutil
import struct
import tempfile
import zlib
from pathlib import Path

MAGIC = b'SILKSEA1'


def package(runtime, blob, output):
    if runtime.resolve() == output.resolve() or blob.resolve() == output.resolve():
        raise ValueError("The output must be separate from both inputs")
    data = blob.read_bytes()
    if len(data) < 22 or data[:8] != MAGIC or zlib.crc32(data[:-4]) != struct.unpack_from('<I', data, len(data)-4)[0]:
        raise ValueError("Invalid Silk SilkJS application blob")
    source, cache = struct.unpack_from('<II', data, 8)
    assets = json.loads(data[16+source+cache:-4])
    if not isinstance(assets, list) or any(not isinstance(pair, list) or len(pair) != 2 or
                                          not all(isinstance(item, str) for item in pair) for pair in assets):
        raise ValueError("Invalid asset table")
    with runtime.open("rb") as src:
        if src.read(4) != b'\x7fELF':
            raise ValueError("Expected an ELF runtime")
        src.seek(-8, 2)
        if src.read(8) == MAGIC:
            raise ValueError("Runtime already contains an application")
        src.seek(0)
        with tempfile.TemporaryDirectory(dir=output.parent) as directory:
            temporary = Path(directory) / 'app'
            with temporary.open('wb') as dst:
                shutil.copyfileobj(src, dst)
                dst.write(data)
                dst.write(struct.pack('<I', len(data)))
                dst.write(MAGIC)
            temporary.chmod((runtime.stat().st_mode & 0o777) | 0o100)
            temporary.replace(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('runtime', 'blob', 'output'):
        parser.add_argument('--'+name, required=True, type=Path)
    options = parser.parse_args()
    try:
        package(options.runtime, options.blob, options.output)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
