"""The package manager built into both runtimes, on offline installs of local packages."""
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile

from harness import Case, Program, Skip
from suites._silkjs_runtime import ENV, runtimes

TITLE = "SilkJS package manager"
ABOUT = ("`silkjs install` of a generated project with only local dependencies on the original Silk's `silkjs` and Silk's "
         "`silkjs-native`. The project depends on 120 `file:` directories and 120 `file:` "
         "tarballs, 40 files each, so the work is hashing, extraction, the store and linking "
         "`node_modules`. Every run must write the same `sjs.lock` and the same installed tree. "
         "Times are whole processes, including a small shell wrapper that resets the state. "
         "Silk also writes a `node_modules/.sjs-managed` marker that original Silk does not; the tree check "
         "leaves that one file out.")
PACKAGES = 120
FILES = 40
# $1 runtime, $2 project, $3 reset: all (store and node_modules), modules (keep store), none.
WRAPPER = r"""#!/bin/sh
set -e
exe=$1; app=$2; reset=$3
export HOME=$app/../home SILKJS_STORE=$app/../store
case $reset in
  all) rm -rf "$SILKJS_STORE" "$app/node_modules" "$app/sjs.lock" ;;
  modules) rm -rf "$app/node_modules" ;;
esac
cd "$app"
"$exe" install >/dev/null
lock=$(sha256sum sjs.lock | cut -c1-16)
tree=$(find node_modules \( -type f -o -type l \) ! -name .sjs-managed | LC_ALL=C sort | sha256sum | cut -c1-16)
echo "lock $lock tree $tree"
"""


def tarball(path, name, index):
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        def add(member, text):
            info = tarfile.TarInfo("package/" + member)
            body = text.encode()
            info.size, info.mtime, info.mode = len(body), 0, 0o644
            tar.addfile(info, io.BytesIO(body))
        add("package.json", json.dumps({"name": name, "version": f"1.{index}.0", "main": "lib/f0.js"}))
        for f in range(FILES):
            add(f"lib/f{f}.js", f"module.exports = {index * 1000 + f};\n" + "// pad\n" * (f * 3))
    path.write_bytes(gzip.compress(data.getvalue(), mtime=0))


def project(root):
    marker = root / "ready"
    if marker.exists():
        return root / "app"
    deps = {}
    for i in range(PACKAGES):
        name = f"dir{i}"
        pkg = root / "packages" / name
        (pkg / "lib").mkdir(parents=True, exist_ok=True)
        (pkg / "package.json").write_text(json.dumps({"name": name, "version": f"2.{i}.0", "main": "lib/f0.js"}))
        for f in range(FILES):
            (pkg / "lib" / f"f{f}.js").write_text(f"module.exports = {i * 1000 + f};\n" + "// pad\n" * f)
        deps[name] = f"file:../packages/{name}"
        archive = root / "archives" / f"tar{i}.tgz"
        archive.parent.mkdir(parents=True, exist_ok=True)
        tarball(archive, f"tar{i}", i)
        deps[f"tar{i}"] = f"file:../archives/tar{i}.tgz"
    app = root / "app"
    app.mkdir(parents=True, exist_ok=True)
    (app / "package.json").write_text(json.dumps({"name": "bench-app", "dependencies": deps}, indent=1))
    (root / "home").mkdir(exist_ok=True)
    marker.write_text("1")
    return app


def parse(out, err):
    line = out.strip().splitlines()[-1] if out.strip() else ""
    if not line.startswith("lock "):
        raise Skip(f"unexpected output {(out + err)[-300:]!r}")
    return line, {}


def cases(ctx):
    found, skipped = runtimes(ctx)
    yield from skipped
    wrapper = ctx.work / "install.sh"
    wrapper.write_text(WRAPPER)
    wrapper.chmod(0o755)
    for reset, title in (("all", "cold install, empty store"), ("modules", "install from a warm store"),
                         ("none", "no-op install")):
        programs = {}
        for label, exe in found.items():
            app = project(ctx.work / f"project-{label}")
            programs[label] = Program(["/bin/sh", wrapper, exe, app, reset], env=ENV)
        yield Case(title, programs, parse, primary="wall_ms", timeout=300)
    yield ("registry install", "needs network access to the npm registry; not measured offline")
