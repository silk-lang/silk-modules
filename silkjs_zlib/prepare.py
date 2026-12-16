"""Build the Node 24 x64 zlib variant used by SilkJS's differential suite."""
import argparse
import hashlib
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import platform
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "build" / "native"
REV = "e63cab040c09d43ceef8cb35508c40044614e906"
URL = f"https://raw.githubusercontent.com/nodejs/node/{REV}/deps/zlib"
UNITS = """adler32.c adler32_simd.c compress.c cpu_features.c crc32.c deflate.c
infback.c inffast.c inftrees.c trees.c uncompr.c zutil.c
contrib/optimizations/inffast_chunk.c contrib/optimizations/inflate.c""".split()
FLAGS = """-O3 -fPIC -mssse3 -DDEFLATE_SLIDE_HASH_SSE2 -DADLER32_SIMD_SSSE3
-DX86_NOT_WINDOWS -DINFLATE_CHUNK_SIMD_SSE2 -DINFLATE_CHUNK_READ_64LE -DHAVE_HIDDEN""".split()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="offline Node deps/zlib directory")
    parser.add_argument("-j", type=int, default=4)
    args = parser.parse_args()
    if platform.machine() != "x86_64" or platform.system() != "Linux":
        parser.error("this configuration targets Linux x86-64 with SSSE3")
    cache = OUT / ("node-zlib-" + REV)
    cache.mkdir(parents=True, exist_ok=True)
    manifest = (HERE / "node-zlib.sha256").read_text().splitlines()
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
                subprocess.run(["curl", "-fsSL", "--retry", "3", "-o", dest, URL + "/" + name], check=True)
            if hashlib.sha256(dest.read_bytes()).hexdigest() != digest:
                raise SystemExit(f"SHA-256 mismatch for {name}")
            if not args.source and not src.exists():
                src.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(dest, src)

        def compile_unit(name):
            obj = root / (name.replace("/", "_") + ".o")
            subprocess.run([os.environ.get("CC", "cc"), *FLAGS, "-I.", "-Icontrib/optimizations",
                            "-c", name, "-o", obj], cwd=root, check=True)
            return obj

        list(pool.map(acquire, manifest))
        objects = list(pool.map(compile_unit, UNITS))
        lib = root / "libsilkjs_zlib.a"
        subprocess.run([os.environ.get("AR", "ar"), "rcs", lib, *objects], check=True)
        (root / "LICENSE").replace(OUT / "node-zlib-LICENSE")
        lib.replace(OUT / lib.name)
        print(OUT / lib.name)


if __name__ == "__main__":
    main()
