"""Build Node 24's bundled Zstandard 1.5.7 (the version the original SilkJS ports).

System libzstd releases compress to different bytes, so byte comparisons with
Node and the original need this archive. Link it with `--cfg nodeZstd`.
"""
import argparse
import hashlib
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "build" / "native"
# Node v24.22.3, the revision prepare.py also pins for zlib.
REV = "e63cab040c09d43ceef8cb35508c40044614e906"
URL = f"https://raw.githubusercontent.com/nodejs/node/{REV}/deps/zstd"
# Node's deps/zstd/zstd.gyp defines, plus ZSTD_NO_TRACE: silk's linker has no
# undefined weak symbols, and tracing is off in Node builds anyway.
FLAGS = "-O3 -fPIC -DXXH_NAMESPACE=ZSTD_ -DZSTD_MULTITHREAD -DZSTD_DISABLE_ASM -DZSTD_NO_TRACE".split()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="offline Node deps/zstd directory")
    parser.add_argument("-j", type=int, default=4)
    args = parser.parse_args()
    cache = OUT / ("node-zstd-" + REV)
    cache.mkdir(parents=True, exist_ok=True)
    manifest = (HERE / "node-zstd.sha256").read_text().splitlines()
    with tempfile.TemporaryDirectory(dir=OUT) as tmp, ThreadPoolExecutor(args.j) as pool:
        root = Path(tmp)

        def acquire(line):
            digest, name = line.split()
            src = (args.source or cache) / name
            dest = root / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            if args.source or src.exists():
                shutil.copyfile(src, dest)
            else:
                subprocess.run(["curl", "-fsSL", "--retry", "5", "--retry-all-errors", "-o", dest,
                                URL + "/" + name], check=True)
            if hashlib.sha256(dest.read_bytes()).hexdigest() != digest:
                raise SystemExit(f"SHA-256 mismatch for {name}")
            if not args.source and not src.exists():
                src.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(dest, src)
            return name

        def compile_unit(name):
            obj = root / (name.replace("/", "_") + ".o")
            subprocess.run([os.environ.get("CC", "cc"), *FLAGS, "-Ilib", "-Ilib/common",
                            "-c", name, "-o", obj], cwd=root, check=True)
            return obj

        names = list(pool.map(acquire, manifest))
        objects = list(pool.map(compile_unit, [n for n in names if n.endswith(".c")]))
        lib = root / "libsilkjs_zstd.a"
        subprocess.run([os.environ.get("AR", "ar"), "rcs", lib, *objects], check=True)
        (root / "LICENSE").replace(OUT / "node-zstd-LICENSE")
        lib.replace(OUT / lib.name)
        print(OUT / lib.name)


if __name__ == "__main__":
    main()
