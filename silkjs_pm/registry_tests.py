"""End-to-end package tests with a temporary loopback-only HTTPS registry."""
import hashlib
import io
import json
import os
from pathlib import Path
import ssl
import subprocess
import sys
import tarfile
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def package(name, dependencies):
    manifest = dict(name=name, version="1.0.0", dependencies=dependencies)
    if name == "demo":
        manifest["bin"] = {"demo": "index.js"}
    if name == "native":
        manifest["scripts"] = {"install": "echo yes >> built"}
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w:gz") as archive:
        for filename, body in [("package.json", json.dumps(manifest).encode()),
                               ("index.js", b"#!/bin/sh\necho hello\n")]:
            entry = tarfile.TarInfo("package/" + filename)
            entry.size = len(body)
            archive.addfile(entry, io.BytesIO(body))
    return manifest, raw.getvalue()


def verify(root, cli):
    requests = []
    routes = {}
    # Each side waits for the other. A serial client cannot pass either
    # pair, regardless of connection latency or the order of arrival.
    gates = {}
    def overlap(first, second):
        a, b = threading.Event(), threading.Event()
        gates[first] = a, b
        gates[second] = b, a
    overlap("/files/demo.tgz", "/registry/@lib%2ftool")

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args):
            pass

        def do_GET(self):
            requests.append(self.path)
            if self.path in gates:
                arrived, partner = gates[self.path]
                arrived.set()
                if not partner.wait(8):
                    self.send_error(503)
                    return
            expected = "Bearer fixture" if self.path.startswith("/registry/") else None
            if self.headers.get("Authorization") != expected:
                self.send_error(403)
            elif self.path not in routes:
                self.send_error(404)
            else:
                data = routes[self.path]
                self.send_response(200)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("ETag", '"fixture"')
                self.end_headers()
                self.wfile.write(data)

    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                    "-keyout", "key.pem", "-out", "cert.pem", "-days", "1",
                    "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1"],
                   check=True, cwd=root, stderr=subprocess.DEVNULL)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(root / "cert.pem", root / "key.pem")
    home = root / "home"
    home.mkdir()
    env = dict(os.environ, HOME=str(home), SILKJS_STORE=str(root / "store"),
               SSL_CERT_FILE=str(root / "cert.pem"), SILKJS_FIXTURE_VALUE="fixture")
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.socket = tls.wrap_socket(server.socket, server_side=True)
        host = "127.0.0.1:" + str(server.server_port)
        origin = "https://" + host
        (home / ".npmrc").write_text(
            f"registry={origin}/registry/\n//{host}/registry/:_authToken=${{SILKJS_FIXTURE_VALUE}}\n")
        for name, deps in [("demo", {"@lib/tool": "1"}), ("@lib/tool", {"demo": "1"})]:
            manifest, data = package(name, deps)
            key = name.replace("/", "%2f")
            url = "/files/" + name + ".tgz"
            routes[url] = data
            manifest["dist"] = dict(tarball=origin+url, shasum=hashlib.sha1(data).hexdigest())
            routes["/registry/" + key] = json.dumps({
                "name": name, "dist-tags": {"latest": "1.0.0"},
                "versions": {"1.0.0": manifest}}).encode()
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        def run(*args, fails=False):
            p = subprocess.run([cli, *args], env=env, cwd=project,
                               text=True, capture_output=True, timeout=30)
            assert (p.returncode != 0) == fails, (args, p.stdout, p.stderr)
            return p.stdout

        try:
            for n in range(2):
                project = root / str(n)
                project.mkdir()
                original = '{\n  "name": "app",\n  "private": true\n}\n'
                file = project / "package.json"
                file.write_text(original)
                out = run("add", "demo", *(["--offline"] if n else []))
                assert "+ demo ^1.0.0" in out
                assert f"{0 if n else 2} downloaded, 2 linked" in out, out
                assert file.read_text() == original[:-3] + ',\n  "dependencies": {\n    "demo": "^1.0.0"\n  }\n}\n'
                modules = project / "node_modules"
                demo = modules / "demo"
                location = demo.resolve()
                tool = location.parent / "@lib/tool"
                assert tool.exists() and not (modules / "@lib/tool").exists()
                assert (tool.resolve().parent.parent / "demo").samefile(demo)
                assert os.access(modules / ".bin/demo", os.X_OK)
                stable = modules.stat().st_ino
                assert "0 downloaded, 0 linked" in run("ci", "--offline")
                assert modules.stat().st_ino == stable
                demo.unlink()
                demo.symlink_to("wrong")
                (modules / "stale").symlink_to("obsolete")
                assert "0 downloaded, 0 linked" in run("ci", "--offline")
                assert demo.samefile(location) and not os.path.lexists(modules / "stale")
                if n == 0:
                    (location.parent.parent / ".linked").unlink()
                    assert "0 downloaded, 1 linked" in run("ci", "--offline")
                assert "- demo" in run("remove", "demo", "--offline")
                assert file.read_text() == original
                for stale in [location, demo, tool, modules / ".bin/demo"]:
                    assert not os.path.lexists(stale), stale
                run("remove", "demo", "--offline", fails=True)
                file.write_text('{"dependencies":{"demo":"1"}}')
                run("ci", "--offline", fails=True)
            assert sorted(requests) == sorted(routes), requests
            # A second graph exercises concurrent metadata acquisition, as
            # well as fetching its lockfile into an empty store.
            project = root / "concurrent"
            project.mkdir()
            packages = ["alpha", "beta", "gamma", "delta"]
            for name in packages:
                info, blob = package(name, {})
                routes["/files/" + name + ".tgz"] = blob
                info["dist"] = dict(tarball=origin+"/files/"+name+".tgz",
                                    shasum=hashlib.sha1(blob).hexdigest())
                routes["/registry/" + name] = json.dumps({
                    "name": name, "versions": {"1.0.0": info}}).encode()
            overlap("/registry/alpha", "/registry/beta")
            (project / "package.json").write_text(json.dumps({
                "dependencies": dict.fromkeys(packages, "1")}))
            assert "4 downloaded, 4 linked" in run("install")
            assert sorted(requests) == sorted(routes), requests
            overlap("/files/alpha.tgz", "/files/beta.tgz")
            env["SILKJS_STORE"] = str(root / "fresh")
            assert "4 downloaded, 0 linked" in run("ci")
            env["SILKJS_STORE"] = str(root / "store")
            manifest, data = package("native", {})
            routes["/files/native.tgz"] = data
            manifest["dist"] = dict(tarball=origin+"/files/native.tgz", shasum=hashlib.sha1(data).hexdigest())
            routes["/registry/native"] = json.dumps({
                "name": "native", "dist-tags": {"latest": "1.0.0"},
                "versions": {"1.0.0": manifest}}).encode()
            project = root / "build"
            project.mkdir()
            file = project / "package.json"
            config = {"dependencies": {"demo": "1", "native": "1"}}
            file.write_text(json.dumps(config))
            assert "3 linked" in run("install")
            native = project / "node_modules/native"
            demo = project / "node_modules/demo"
            assert (native / "package.json").stat().st_nlink > 1
            assert not (native / "built").exists()
            config["allowBuilds"] = {"native": True, "demo": True}
            file.write_text(json.dumps(config))
            assert "1 linked" in run("ci", "--offline")
            assert (native / "package.json").stat().st_nlink == 1
            assert (demo / "package.json").stat().st_nlink > 1
            assert (native.resolve().parent.parent / ".built").exists()
            assert not (demo.resolve().parent.parent / ".built").exists()
            assert "0 linked" in run("ci", "--offline")
            assert (native / "built").read_text() == "yes\n"
            # A local archive and a remote URL with identical bytes share one
            # package, then removing the remote alias selects the local source.
            project = root / "archives"
            project.mkdir()
            file = project / "package.json"
            _, data = package("single", {})
            routes["/files/single.tgz"] = data
            (project / "single.tgz").write_bytes(data)
            config = {"dependencies": {"away": origin+"/files/single.tgz", "near": "file:single.tgz"}}
            file.write_text(json.dumps(config))
            out = run("install")
            assert "1 packages:" in out and "1 linked" in out, out
            archive = project / "node_modules/near"
            assert archive.samefile(project / "node_modules/away")
            lock = project / "sjs.lock"
            assert '"single@1.0.0+' in lock.read_text() and origin+"/files/single.tgz" in lock.read_text()
            assert "0 linked" in run("ci", "--offline")
            del config["dependencies"]["away"]
            file.write_text(json.dumps(config))
            run("install", "--offline")
            assert '"resolved":"file:single.tgz"' in lock.read_text()
            (project / "node_modules").rename(project / "saved")
            env["SILKJS_STORE"] = str(root / "empty")
            assert "1 linked" in run("ci", "--offline")
            assert (archive / "index.js").is_file()
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        verify(Path(tmp), str(Path(sys.argv[1]).resolve()))
