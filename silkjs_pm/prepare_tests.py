"""Exercise repository builds with a synthetic, entirely offline store."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile


def archive(store, manifest):
    buffer = io.BytesIO()
    with tarfile.open(mode="w:gz", fileobj=buffer) as tar:
        for name, data in [("package.json", json.dumps(manifest).encode()),
                           ("index.js", b"module.exports = 1;\n")]:
            entry = tarfile.TarInfo("package/" + name)
            entry.size = len(data)
            tar.addfile(entry, io.BytesIO(data))
    raw = buffer.getvalue()
    digest = hashlib.sha512(raw)
    file = store / ("tgz-" + digest.hexdigest())
    file.write_bytes(raw)
    return file, "sha512-" + base64.b64encode(digest.digest()).decode()


def check(root, cli):
    store = root / "store"
    store.mkdir()
    env = dict(os.environ, HOME=str(root), SILKJS_STORE=str(store))
    git_id = "0123456789abcdef0123456789abcdef01234567"
    spec = "github:acme/built#" + git_id
    resolved = "https://codeload.github.com/acme/built/tar.gz/" + git_id
    dep = dict(name="tool", version="1.0.0")
    tool, sri = archive(store, dep)
    dep["dist"] = dict(tarball="https://example.invalid/tool.tgz", integrity=sri)
    metadata = dict(name="tool", versions={"1.0.0": dep})
    doc = hashlib.sha256(b"https://registry.npmjs.org/tool").hexdigest()
    (store / ("doc-" + doc)).write_text("\n" + json.dumps(metadata))
    key = store / ("source-" + hashlib.sha256(spec.encode()).hexdigest())

    def register(script):
        pkg = dict(name="built", version="1.2.0", devDependencies={"tool": "1"},
                   scripts={"prepare": script})
        raw, integrity = archive(store, pkg)
        record = dict(name=spec, directSource=True, resolved=resolved,
                      version="1.2.0+12345678", integrity=integrity, manifest=pkg)
        key.write_text(json.dumps(record))
        return raw

    raw = register("test -f node_modules/tool/index.js && echo once >> \"$HOME/log\" && printf made >made.txt")
    root_manifest = dict(dependencies={"built": spec})

    def install(folder, verb="install", fails=False):
        folder.mkdir(exist_ok=True)
        (folder / "package.json").write_text(json.dumps(root_manifest))
        result = subprocess.run([cli, verb, "--offline"], cwd=folder, env=env,
                                capture_output=True, text=True, timeout=30)
        assert (result.returncode != 0) == fails, (result.stdout, result.stderr)
        return result.stderr

    first = root / "app"
    assert "built@1.2.0+" in install(first)
    pkg = first / "node_modules/built"
    assert (pkg / "index.js").read_text() == "module.exports = 1;\n"
    assert not (pkg / "made.txt").exists()
    assert '"hasPrepare":true' in (first / "sjs.lock").read_text()
    root_manifest["allowBuilds"] = {"built": True}
    assert "skipped" not in install(first, "ci")
    assert (pkg / "made.txt").read_text() == "made"
    assert not (pkg / "node_modules").exists()
    assert not (pkg / "sjs.lock").exists()
    assert not (first / "node_modules/tool").exists()
    assert not list((store / "staging").iterdir())
    # A prepared entry must be usable even without either input tarball.
    raw.unlink()
    tool.rename(store / "saved")
    second = root / "other"
    install(second)
    assert (second / "node_modules/built/made.txt").read_text() == "made"
    assert (root / "log").read_text() == "once\n"
    # Restore the build dependency and test a failed build before publication.
    (store / "saved").rename(tool)
    register("exit 3")
    assert "repository preparation failed" in install(root / "fail", fails=True)
    assert not (root / "fail/node_modules").exists()
    assert not list((store / "staging").iterdir())


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        check(Path(directory), str(Path(sys.argv[1]).resolve()))
