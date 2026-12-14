"""End-to-end tests for the two inspector executables built by the root project."""
import base64
import json
from pathlib import Path
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import zlib


BIN = Path(sys.argv[1] if len(sys.argv) > 1 else ".vel-cache/out").resolve()


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def frame(w, h):
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress((b"\0" + b"\x18\x78\x78\xff" * w) * h)) + chunk(b"IEND", b""))


def check_sheet(png):
    assert struct.unpack_from(">II", png, 16) == (344, 120)
    data = b""
    i = 8
    while i < len(png):
        size = struct.unpack_from(">I", png, i)[0]
        if png[i+4:i+8] == b"IDAT":
            data += png[i+8:i+8+size]
        i += size + 12
    raw = zlib.decompress(data)
    for x in [9, 177 + 70]:
        start = 1 + x * 4 + 33 * (344 * 4 + 1)
        assert raw[start:start+4] == b"\x18\x78\x78\xff"


class App(socketserver.StreamRequestHandler):
    def handle(self):
        message = json.loads(self.rfile.readline())
        self.server.calls.append(message)
        cmd = message["cmd"]
        answer = {"ok": True}
        if cmd == "hello":
            answer["extensions"] = [{"id": "test.host", "commands": ["query", "ping"],
                                     "tools": [{"command": "query", "title": "Query", "readOnly": True,
                                                "inputSchema": {"type": "object"}}]}]
        elif cmd == "wait":
            self.server.waits += 1
            if self.server.waits % 2:
                answer = {"ok": False, "pending": True}
        elif cmd == "snapshot":
            answer["text"] = "☀\nsecond line\n"
        elif cmd == "screenshot":
            self.server.frames += 1
            w = 4 if self.server.frames % 2 else 1
            answer.update(frame=self.server.frames, width=w, height=2, scale=1,
                          png=base64.b64encode(frame(w, 2)).decode())
        elif cmd == "bad":
            self.wfile.write(b"BAD\n")
            return
        else:
            answer["echo"] = message
        self.wfile.write(json.dumps(answer).encode() + b"\r\n")


def exercise(server, address, directory):
    server.calls = []
    server.frames = server.waits = 0

    def cli(*args, expected=0):
        proc = subprocess.run([BIN / "ui-inspect-cli", "--connect", address, *args], timeout=10,
                              capture_output=True, text=True)
        assert proc.returncode == expected, (proc, proc.stderr)
        return proc.stdout

    assert cli("snapshot") == "☀\nsecond line\n"
    assert json.loads(cli("snapshot", "--json"))["text"] == "☀\nsecond line\n"
    assert json.loads(cli("wait"))["ok"] and server.waits == 2
    cli("wait", "--timeout", "8", expected=1)
    cli("pick", "x", "2", expected=2)
    cli("raw", "[]", expected=2)
    cli("raw", '{"cmd":"bad"}', expected=2)
    cli("press", "F2", "--modifiers", "shift,ctrl")
    assert server.calls[-1] == dict(cmd="press", id=1, key="F2", modifiers=["shift", "ctrl"])
    cli("set-style", 'font: "test"', "--node", "33")
    assert server.calls[-1] == dict(cmd="setStyle", id=1, style='font: "test"', node=33)
    sheet = directory / "sheet.png"
    cli("capture", sheet, "--count", "25", expected=2)
    cli("capture", sheet, "--count", "2", "--interval", "16", "--tile-width", "160")
    check_sheet(sheet.read_bytes())
    assert server.calls[-1] == dict(cmd="screenshot", maxWidth=160)

    lines = ["!", '{"method":"notifications/initialized"}', '{"id":0}', '{"method":"missing","id":1}']
    for method, params in [
        ("initialize", {"protocolVersion": "2025-11-25"}), ("ping", {}), ("tools/list", {}),
        ("tools/call", {"name": "test_host_query", "arguments": {"id": 8, "cmd": "override", "a": [1]}}),
        ("tools/call", {"name": "ui_snapshot"}), ("tools/call", {"name": "ui_screenshot"}),
        ("tools/call", {"name": "ui_query", "arguments": []}), ("tools/call", {"name": "missing"}),
        ("tools/call", {"name": "ui_capture", "arguments": {"count": 0}}),
        ("tools/call", {"name": "ui_capture", "arguments": {"count": 2, "intervalMs": 16, "tileWidth": 160}}),
    ]:
        lines.append(json.dumps(dict(jsonrpc="2.0", method=method, id=f"id:{len(lines)}", params=params)))
    result = subprocess.check_output([BIN / "ui-inspect-mcp", "--connect", address], timeout=15,
                                     input="\n".join(lines), text=True)
    replies = list(map(json.loads, result.splitlines()))
    assert len(replies) == len(lines) - 1
    assert [r["error"]["code"] for r in replies[:3]] == [-32700, -32600, -32601]
    assert replies[3]["id"] == "id:4" and replies[3]["result"]["protocolVersion"] == "2025-11-25"
    assert replies[4]["result"] == {}
    tools = replies[5]["result"]["tools"]
    assert len(tools) == 30 and tools[28]["annotations"]["readOnlyHint"]
    assert json.loads(replies[6]["result"]["content"][0]["text"])["echo"] == dict(cmd="test.host.query", a=[1])
    assert replies[7]["result"]["content"][0]["text"] == "☀\nsecond line\n"
    assert base64.b64decode(replies[8]["result"]["content"][0]["data"]) == frame(4, 2)
    assert all(r["error"]["code"] == -32602 for r in replies[9:12])
    assert '"frame":5' in replies[12]["result"]["content"][1]["text"]
    assert server.calls[-2:] == [dict(cmd="screenshot", maxWidth=160)] * 2
    assert struct.unpack_from(">II", base64.b64decode(replies[12]["result"]["content"][0]["data"]), 16) == (344, 360)


with tempfile.TemporaryDirectory() as work:
    for kind, path in [(socketserver.UnixStreamServer, work + "/app.sock"),
                       (socketserver.TCPServer, ("127.0.0.1", 0))]:
        with kind(path, App) as server:
            address = path if isinstance(path, str) else f"tcp:{server.server_address[1]}"
            thread = threading.Thread(target=server.serve_forever, args=(.01,), daemon=True)
            thread.start()
            try:
                exercise(server, address, Path(work))
            finally:
                server.shutdown()
                thread.join()
print("Inspector CLI and MCP passed over Unix and TCP")
