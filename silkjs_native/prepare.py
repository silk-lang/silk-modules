"""Build the pinned native libraries used by the optional SilkJS packages."""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "build/native"
MODULES = "f87d6157f4d38a09894a14c2003acfd984765eb7"


def run(*cmd, **opts):
    subprocess.run(cmd, check=True, **opts)


def sources(repo, work, selected):
    # Read the committed patches, generated headers and native build lists.
    # No local modifications or executable build steps from the checkout.
    if not repo.is_dir():
        repo = CACHE / "modules.git"
        if not repo.exists():
            run("git", "init", "-q", "--bare", repo)
        if subprocess.run(["git", "-C", repo, "cat-file", "-e", MODULES]).returncode:
            run("git", "-C", repo, "fetch", "--depth=1", "https://github.com/silk-lang/modules.git", MODULES)
    paths = ["silkjs/modules/native/" + name for name in selected]
    archive = work / "inputs.tar"
    run("git", "-C", repo, "archive", "-o", archive, MODULES, *paths)
    with tarfile.open(archive) as tar:
        tar.extractall(work, filter="data")
    return work / "silkjs/modules/native"


def download(name, directory, source):
    pin, = tomllib.loads((source / "silk.toml").read_text())["native"]["archive"].values()
    archive = CACHE / (name + ".tar.gz")
    temp = directory / "download"
    file = archive if archive.exists() else temp
    if file == temp:
        run("curl", "-fsSL", "--retry", "3", "-o", file, pin["url"])
    with file.open("rb") as fp:
        if hashlib.file_digest(fp, "sha256").hexdigest() != pin["sha256"]:
            raise SystemExit(f"Checksum mismatch for {file}")
    if file == temp:
        file.replace(archive)
    with tarfile.open(archive) as tar:
        root = tar.getmembers()[0].name.split("/")[0]
        tar.extractall(directory, filter="data")
    return directory / root


def recipe(name, src, upstream):
    if name == "brotli":
        c = upstream / "c"
        inc = [src / "patched/include", c / "include", c / "dec"]
        files = sorted((c / "common").glob("*.c")) + sorted((c / "enc").glob("*.c"))
        files += [c / "dec" / (f + ".c") for f in ("bit_reader", "huffman", "prefix", "state", "static_init")]
        files.append(src / "patched/dec/decode.c")
        yield files, ["-O2"], inc
        return
    # Consume only the pinned file, flag and include lists. Preserve their
    # ordering, in particular generated OpenSSL headers before release headers.
    text = (src / "build.silk").read_text()
    groups = re.findall(r"static fn (?:group|sources)\d+\(.*?\n\}", text, re.S)
    if len(groups) != {"openssl": 35, "wamr": 4}[name]:
        raise ValueError("Unexpected native build list")
    for group in groups:
        if f'== "{platform.system().lower()}"' not in group:
            continue
        spec = group.split("Plan.compile", 1)[1]
        if "compileSources" in group:
            files = sorted((src / "glue").glob("*.c"))
        else:
            count, block = re.search(r"let files: \[string; (\d+)\] = \[(.*?)\]", group, re.S).groups()
            base = src if "sourcePath(files[at])" in spec else upstream
            files = [base / item for item in re.findall(r'"([^"]+)"', block)]
            if len(files) != int(count):
                raise ValueError("Incomplete source list")
        flags, incs = re.findall(r"&\[(.*?)\]", spec, re.S)
        flags = json.loads("[" + flags.rstrip().rstrip(",") + "]")
        dirs = [(src if local else upstream) / path for local, path in re.findall(
            r'(?:(sourcePath)\(|Plan.archivePath\("[^"]+", )"([^"]*)"\)', incs)]
        yield files, flags, dirs


def build(name, src, work, jobs):
    work.mkdir()
    upstream = download(name, work, src)
    units = []
    objects = []
    for files, flags, inc in recipe(name, src, upstream):
        for file in files:
            obj = work / f"{len(objects):04d}.o"
            objects.append(obj)
            units.append([os.environ.get("CC", "cc"), "-fPIC", *flags, *["-I" + str(d) for d in inc],
                          "-c", file, "-o", obj])
    if not units:
        raise SystemExit("No sources for " + platform.system())
    print(f"{name} compiling {len(units)} files", flush=True)
    with concurrent.futures.ThreadPoolExecutor(jobs) as pool:
        list(pool.map(lambda cmd: run(*cmd), units))
    result = work / f"libsilkjs_{name}.a"
    run(os.environ.get("AR", "ar"), "rcs", result, *objects)
    result.replace(CACHE / result.name)
    for file in [*upstream.glob("LICENSE*"), *src.glob("vendor/**/LICENSE*"), *upstream.glob("NOTICE*"),
                 *upstream.glob("COPYING*"), *src.glob("vendor/ATTRIBUTIONS*")]:
        if file.is_file():
            shutil.copyfile(file, CACHE / f"{name}-{file.parent.name}-{file.name}")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("names", nargs="+", choices=["amaro", "brotli", "openssl", "wamr"])
    cli.add_argument("--modules", type=Path, default=ROOT.parent / "modules")
    cli.add_argument("-j", type=int, default=min(4, os.cpu_count() or 1))
    args = cli.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        work = Path(tmp)
        selected = list(dict.fromkeys(args.names))
        if "amaro" in selected:
            run(sys.executable, ROOT / "silkjs_amaro/prepare.py", "--out", CACHE)
            selected.remove("amaro")
        if not selected:
            raise SystemExit(0)
        inputs = sources(args.modules, work, selected)
        for name in selected:
            build(name, inputs / name, work / name, args.j)
