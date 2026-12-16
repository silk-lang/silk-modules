"""A loopback npm registry for the parity scenarios.

Packuments and tarballs are built in memory from plain dictionaries, with fixed
timestamps, so two runs see the same bytes. Every request is logged.
"""
import gzip
import hashlib
import base64
import io
import json
import tarfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def tarball(files, prefix="package"):
    """A gzip tarball of `files` (path -> text, or (text, mode))."""
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for path in sorted(files):
            body = files[path]
            mode = 0o644
            if isinstance(body, tuple):
                body, mode = body
            data = body.encode() if isinstance(body, str) else body
            entry = tarfile.TarInfo(prefix + "/" + path)
            entry.size = len(data)
            entry.mode = mode
            archive.addfile(entry, io.BytesIO(data))
    packed = io.BytesIO()
    with gzip.GzipFile(fileobj=packed, mode="wb", mtime=0) as stream:
        stream.write(raw.getvalue())
    return packed.getvalue()


class Registry:
    def __init__(self):
        self.lock = threading.Lock()
        self.reset()
        owner = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *args):
                pass

            def do_GET(self):
                owner.serve(self)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.port = self.server.server_address[1]
        self.url = "http://127.0.0.1:%d/" % self.port
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def reset(self):
        with self.lock:
            self.packages = {}
            self.files = {}
            self.requests = []
            self.tokens = {}
            self.broken = set()

    def take_requests(self):
        with self.lock:
            seen, self.requests = self.requests, []
        return seen

    def publish(self, name, version, manifest=None, files=None, tag="latest", corrupt=False, dist=None):
        """Adds one version. `manifest` holds the fields besides name and version."""
        manifest = dict(manifest or {})
        manifest["name"] = name
        manifest["version"] = version
        contents = {"index.js": "module.exports = %s;\n" % json.dumps(name + "@" + version)}
        contents.update(files or {})
        contents["package.json"] = json.dumps(manifest, indent=2) + "\n"
        data = tarball(contents)
        bare = name.split("/")[-1]
        path = "/%s/-/%s-%s.tgz" % (name, bare, version)
        listed = dict(manifest)
        scripts = manifest.get("scripts", {})
        if any(k in scripts for k in ("preinstall", "install", "postinstall")) or "binding.gyp" in contents:
            listed["hasInstallScript"] = True
        listed["dist"] = {
            "tarball": self.url.rstrip("/") + path,
            "shasum": hashlib.sha1(data).hexdigest(),
            "integrity": "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode(),
        }
        if dist:
            listed["dist"].update(dist)
            for key in [k for k, v in listed["dist"].items() if v is None]:
                del listed["dist"][key]
        with self.lock:
            self.files[path] = (b"corrupt" + data) if corrupt else data
            doc = self.packages.setdefault(name, {"name": name, "dist-tags": {}, "versions": {}})
            doc["versions"][version] = listed
            if tag:
                doc["dist-tags"][tag] = version

    def tag(self, name, tag, version):
        with self.lock:
            self.packages[name]["dist-tags"][tag] = version

    def serve(self, request):
        path = request.path
        with self.lock:
            self.requests.append(path)
            token = None
            for prefix, value in self.tokens.items():
                if path.startswith(prefix):
                    token = value
            data = self.files.get(path)
            name = path[1:].replace("%2f", "/").replace("%2F", "/")
            doc = self.packages.get(name)
            body = None
            if doc is not None:
                body = json.dumps(doc, sort_keys=True).encode()
            broken = path in self.broken
        if token is not None and request.headers.get("Authorization") != "Bearer " + token:
            return self.answer(request, 401, b"{}")
        if broken:
            return self.answer(request, 500, b"{}")
        if data is not None:
            return self.answer(request, 200, data, "application/octet-stream")
        if body is None:
            return self.answer(request, 404, b"{}")
        etag = '"%s"' % hashlib.sha1(body).hexdigest()
        if request.headers.get("If-None-Match") == etag:
            request.send_response(304)
            request.send_header("ETag", etag)
            request.send_header("Content-Length", "0")
            request.end_headers()
            return
        self.answer(request, 200, body, "application/json", etag)

    @staticmethod
    def answer(request, status, body, kind="application/json", etag=None):
        request.send_response(status)
        request.send_header("Content-Type", kind)
        request.send_header("Content-Length", str(len(body)))
        if etag:
            request.send_header("ETag", etag)
        request.end_headers()
        request.wfile.write(body)
