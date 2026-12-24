"""Build the native WebGPU DLL from an x64 Visual Studio developer shell."""
from hashlib import sha256
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile


HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "build" / "gpu"
# modules/lib/native/toolchains.lock.json, webgpu + dxc, x86_64-pc-windows-msvc
DAWN = ("https://github.com/google/dawn/releases/download/v20261027.184652/"
        "Dawn-106704a9ac3fc21b1580ea85aea302ac17d416f1-windows-latest-Release.tar.gz")
DAWN_SHA256 = "2b082c284f078b9f91a91a6b2cf805fa42c18f60b8dcaab70476a5e5e24b74ee"
DXC = "https://github.com/microsoft/DirectXShaderCompiler/releases/download/v1.9.2609/dxc_2026_09_29.zip"
DXC_SHA256 = "ad31b1fc8443175d204f77a611fdb3ef2ec42759bdc2f1167368de24a4a7e7f1"


def fetch(url, digest):
    archive = OUT / url.rsplit("/", 1)[1]
    source = archive
    if not archive.exists():
        source = archive.with_suffix(".part")
        urllib.request.urlretrieve(url, source)
    check = sha256()
    with source.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            check.update(chunk)
    if check.hexdigest() != digest:
        raise SystemExit(f"SHA-256 mismatch for {source}")
    if source != archive:
        source.replace(archive)
    return archive


def exports():
    # Keep the loader and the Windows export list synchronized when regenerating
    # the schema or adding an optional extension.
    names = set()
    for path in ["sys/lib.silk", "lib.silk", "shared_texture.silk"]:
        source = (HERE / "webgpu" / path).read_text(encoding="utf-8")
        names.update(re.findall(r'"((?:wgpu|silk)\w+)\\0"', source))
    if len([s for s in names if s.startswith(("wgpu", "silk_wgpu"))]) < 202:
        raise SystemExit("Incomplete WebGPU ABI export list")
    return sorted(names)


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    dawn = fetch(DAWN, DAWN_SHA256)
    dxc = fetch(DXC, DXC_SHA256)
    with tempfile.TemporaryDirectory(dir=OUT) as scratch:
        temp = Path(scratch)
        subprocess.run(["tar", "-xzf", dawn, "--strip-components=1", "-C", temp], check=True)
        definition = temp / "exports.def"
        definition.write_text("EXPORTS\n" + "\n".join(exports()) + "\n", encoding="ascii")
        sources = [HERE / "webgpu" / "sys" / f"{stem}.c" for stem in ["abi", "callbacks", "extensions"]]
        subprocess.run([
            "clang", "--target=x86_64-pc-windows-msvc", "-fuse-ld=lld", "-fms-runtime-lib=dll",
            "-std=c11", "-O2", "-D_CRT_SECURE_NO_WARNINGS", "-shared", "-I", temp / "include",
            *sources, temp / "lib/webgpu_dawn.lib", "-Wl,/def:exports.def", "-luser32",
            "-lonecore_apiset", "-ldxguid", "-o", "silk_dawn.dll"
        ], cwd=temp, check=True)
        with zipfile.ZipFile(dxc) as compiler:
            for name in ["dxcompiler.dll", "dxil.dll"]:
                with compiler.open(f"bin/x64/{name}") as source, (temp / name).open("wb") as target:
                    shutil.copyfileobj(source, target)
        for name in ["dxcompiler.dll", "dxil.dll", "silk_dawn.dll"]:
            (temp / name).replace(OUT / name)


if __name__ == "__main__":
    build()
