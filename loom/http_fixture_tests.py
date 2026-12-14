"""Exercise the actual fixed-port task server and compare all source CRCs."""
import http.client
from pathlib import Path
import subprocess
import time
import zlib

CRCS = (
    0xad88f8ee, 0x8f699f99, 0x9a962eeb, 0xdc5f97b5,
    0xcbddc6d5, 0xf720cd4a, 0x123053b6, 0x3e8af39e,
    0x27fb4860, 0x17b79a54, 0x5a106e92, 0xda4fe64b,
)


def request(method, path, status=200):
    connection = http.client.HTTPConnection("127.0.0.1", 28183, timeout=5)
    try:
        connection.request(method, path)
        response = connection.getresponse()
        assert response.status == status, (path, response.status, status)
        return response.getheaders(), response.read()
    finally:
        connection.close()


def main():
    binary = Path(__file__).resolve().parents[1] / "build/loom/http-fixture"
    with subprocess.Popen([binary]) as server:
        try:
            for _ in range(250):
                assert server.poll() is None, "HTTP fixture did not start"
                try:
                    request("GET", "/missing", 404)
                    break
                except ConnectionRefusedError:
                    time.sleep(.02)
            for i, crc in enumerate(CRCS):
                ext, mime = ("jpg", "jpeg") if i % 2 else ("png", "png")
                path = f"/photo-{i:02}.{ext}"
                headers, data = request("GET", path)
                assert zlib.crc32(data) == crc
                assert dict(headers)["Content-Type"] == "image/" + mime
                assert dict(headers)["Content-Length"] == str(len(data))
                assert request("HEAD", path) == (headers, b"")
            assert zlib.crc32(request("GET", "/tmp/%2e./%70hoto-08.png?version=1")[1]) == CRCS[8]
            request("GET", "/folder/photo-08.png", 404)
            request("GET", "/photo%2F08.png", 403)
            request("GET", "/photo-08.%xx", 500)
            request("POST", "/photo-08.png", 405)
        finally:
            server.terminate()
            server.wait(timeout=5)
    print("Loom HTTP fixture passed 12 PNG/JPEG CRCs, HEAD, normalization and error checks")


if __name__ == "__main__":
    main()
