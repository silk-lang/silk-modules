"""End-to-end tests for the two inspector executables built by the root project."""
import base64
import json
import os
import time
from pathlib import Path
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import zlib


BIN = Path(sys.argv[1] if len(sys.argv) > 1 else ".silk-cache/out").resolve()


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def frame(w, h, color=b"\x18\x78\x78\xff"):
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress((b"\0" + color * w) * h)) + chunk(b"IEND", b""))


def check_sheet(png, colors=(b"\x18\x78\x78\xff",) * 2):
    assert struct.unpack_from(">II", png, 16) == (344, 120)
    data = b""
    i = 8
    while i < len(png):
        size = struct.unpack_from(">I", png, i)[0]
        if png[i+4:i+8] == b"IDAT":
            data += png[i+8:i+8+size]
        i += size + 12
    raw = zlib.decompress(data)
    for x, color in zip([88, 256], colors):
        start = 1 + x * 4 + 33 * (344 * 4 + 1)
        assert raw[start:start+4] == color


class App(socketserver.StreamRequestHandler):
    def handle(self):
        message = json.loads(self.rfile.readline())
        self.server.calls.append(message)
        if not isinstance(message, dict):
            return
        cmd = message["cmd"]
        answer = {"ok": True}
        if cmd == "hello":
            answer["extensions"] = [{"id": "test.host", "commands": ["query", "ping"],
                                     "tools": [{"command": "query", "title": "Query", "readOnly": True,
                                                "inputSchema": {"type": "object"}}]}]
        elif cmd == "wait":
            self.server.waits += 1
            if self.server.waits % 2 or message.get("testId") == "never":
                answer = {"ok": False, "pending": True}
        elif cmd == "snapshot":
            answer["text"] = "☀\nsecond line\n"
        elif cmd == "screenshot":
            self.server.frames += 1
            color = b"\x18\x78\x78\xff"
            w = 4 if self.server.frames % 2 else 1
            if self.server.frames >= 4:
                w = 4
                color = b"\xff\x00\x00\xff" if self.server.frames == 4 else b"\x00\x00\xff\xff"
                time.sleep(.012)
            answer.update(frame=self.server.frames, width=w, height=2, scale=1,
                          png=base64.b64encode(frame(w, 2, color)).decode())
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
    # Text replies print their text even with --json, as in the original Silk.
    assert cli("snapshot", "--json") == "☀\nsecond line\n"
    assert json.loads(cli("wait"))["ok"] and server.waits == 2
    waited = subprocess.run([BIN / "ui-inspect-cli", "--connect", address, "wait", "--timeout", "8", "--test-id", "never"],
                            timeout=10, capture_output=True, text=True)
    assert waited.returncode == 1 and waited.stderr == "ui-inspect-cli: timed out\n", waited
    cli("pick", "x", "2", expected=2)
    cli("raw", "[]", expected=2)
    cli("raw", '{"cmd":"bad"}', expected=2)
    cli("press", "F2", "--modifiers", "shift,ctrl")
    assert server.calls[-1] == dict(cmd="press", id=1, key="F2", modifiers=["shift", "ctrl"])
    cli("set-style", 'font: "test"', "--node", "33")
    assert server.calls[-1] == dict(cmd="setStyle", id=1, style='font: "test"', node=33)
    sheet = directory / "sheet.png"
    cli("capture", sheet, "--count", "25", expected=1)
    cli("capture", sheet, "--count", "2", "--interval", "16", "--tile-width", "160")
    check_sheet(sheet.read_bytes())
    assert server.calls[-1] == dict(cmd="screenshot", count=2, intervalMs=16, tileWidth=160, maxWidth=160)

    lines = ["!", '{"method":"notifications/initialized"}', '{"id":0}', '{"method":"missing","id":1}']
    for method, params in [
        ("initialize", {"protocolVersion": "2025-11-25"}), ("ping", {}), ("tools/list", {}),
        ("tools/call", {"name": "test_host_query", "arguments": {"id": 8, "cmd": "override", "a": [1]}}),
        ("tools/call", {"name": "ui_snapshot"}), ("tools/call", {"name": "ui_screenshot"}),
        ("tools/call", {"name": "ui_query", "arguments": []}), ("tools/call", {"name": "missing"}),
        ("tools/call", {"name": "ui_capture", "arguments": {"count": 100000}}),
        ("tools/call", {"name": "ui_capture", "arguments": {"count": 2, "intervalMs": 100, "columns": 2, "tileWidth": 160}}),
    ]:
        lines.append(json.dumps(dict(jsonrpc="2.0", method=method, id=f"id:{len(lines)}", params=params)))
    result = subprocess.check_output([BIN / "ui-inspect-mcp", "--connect", address], timeout=15,
                                     input="\n".join(lines) + "\n", text=True)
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
    assert server.calls[-2:] == [dict(cmd="screenshot", count=2, intervalMs=100, columns=2, tileWidth=160, maxWidth=160)] * 2
    content = replies[12]["result"]["content"]
    assert content[0]["type"] == "image" and content[0]["mimeType"] == "image/png"
    check_sheet(base64.b64decode(content[0]["data"]), (b"\xff\x00\x00\xff", b"\x00\x00\xff\xff"))
    samples = json.loads(content[1]["text"].split("Samples: ")[1])
    assert [sample["frame"] for sample in samples] == [4, 5]
    assert 10 <= samples[0]["elapsedMs"] < samples[1]["elapsedMs"] and samples[1]["elapsedMs"] >= 109
    assert sum(isinstance(call, dict) and call["cmd"] == "screenshot" for call in server.calls) == 5
    source = {"a": [1, -2500.5, True, False, None], "b": 'q"\n', "c": {}}
    raw = cli("raw", json.dumps(dict(cmd="echo", **source)))
    assert json.loads(raw)["echo"] == dict(cmd="echo", **source)


def live(work):
    path = Path(work) / "inbox.sock"
    calls = [
        ("initialize", {"protocolVersion": "2025-03-26"}),
        ("initialize", {"protocolVersion": "1999-01-01"}),
        ("tools/list", {}),
    ]
    for name, args in [
        ("ui_snapshot", {}), ("ui_inspect", {"role": "button", "name": "New"}),
        ("ui_query", {"label": "New", "exact": True}),
        ("ui_click", {"label": "New", "modifiers": ["shift"]}), ("ui_events", {}),
        ("ui_screenshot", {"node": 20}), ("ui_wait", {"role": "button", "name": "Archive"}),
        ("ui_wait", {"name": "nothing like it", "timeout": 200}),
        ("ui_click", {"name": "no such button"}), ("fly", {}),
    ]:
        calls.append(("tools/call", {"name": name, "arguments": args}))

    def send(batch):
        lines = [json.dumps(dict(jsonrpc="2.0", method=method, id=f"id:{i}", params=params))
                 for i, (method, params) in enumerate(batch)]
        result = subprocess.check_output([BIN / "ui-inspect-mcp", "--connect", path], timeout=15,
                                         input="\n".join(lines) + "\n", text=True)
        replies = list(map(json.loads, result.splitlines()))
        assert [r["id"] for r in replies] == [f"id:{i}" for i in range(len(batch))]
        return replies

    app = subprocess.Popen([BIN / "loom-host-tests"], env=dict(os.environ, INSPECT_TEST_SOCKET=str(path)))
    try:
        until = time.monotonic() + 10
        while not path.exists():
            assert app.poll() is None and time.monotonic() < until, "inbox host unavailable"
            time.sleep(.01)
        # A call issued before tools/list discovers and forwards extension
        # arguments. Reconnection preserves the application's extension state.
        early = send([("tools/call", {"name": "notes_add", "arguments": {"text": "milk"}})])
        assert json.loads(early[0]["result"]["content"][0]["text"])["count"] == 1
        replies = send(calls)
        assert replies[0]["result"]["protocolVersion"] == "2025-03-26"
        assert replies[0]["result"]["serverInfo"]["name"] == "silk-ui-inspect"
        assert replies[1]["result"]["protocolVersion"] == "2025-06-18"
        tools = replies[2]["result"]["tools"]
        assert len(tools) == 31
        assert [x["name"] for x in tools[-3:]] == ["notes_count", "notes_list", "notes_add"]
        assert tools[-1]["description"] == "Adds a note to the list."
        assert tools[-1]["inputSchema"]["required"] == ["text"]
        ext = send([("tools/call", {"name": name}) for name in ("notes_count", "notes_list")])
        assert json.loads(ext[0]["result"]["content"][0]["text"])["count"] == 1
        assert json.loads(ext[1]["result"]["content"][0]["text"])["items"] == [{"text": "milk"}]
        assert replies[-1]["error"]["code"] == -32602
        results = [r["result"] for r in replies[3:-1]]
        assert [r["isError"] for r in results] == [False] * 7 + [True, True], results
        row = [r["content"][0] for r in results]
        assert row[0]["text"].startswith("box #1") and "Welcome to the retained tree" in row[0]["text"]
        assert "style motion {" in row[1]["text"] and "New" in row[1]["text"]
        assert json.loads(row[2]["text"])["count"] == 1
        assert json.loads(row[3]["text"])["node"] == 10
        events = json.loads(row[4]["text"])["events"]
        assert any(e["kind"] == "click" and e["target"] == 10 for e in events)
        assert row[5]["type"] == "image" and row[5]["mimeType"] == "image/png"
        shot = base64.b64decode(row[5]["data"])
        assert 0 < struct.unpack_from(">I", shot, 16)[0] < 360
        assert json.loads(row[6]["text"])["node"]["id"] == 20
        assert row[7]["text"].startswith("Timed out after 200 ms")
        assert row[8]["text"] == "no node matches"

        # The agent and editor reconnect independently between changes.
        # Entry ids and target snapshots belong to the running app.
        catalog = {tool["name"]: tool for tool in replies[2]["result"]["tools"]}
        assert "ui_resolve" in catalog["ui_edits"]["description"]
        assert "rebuilt" in catalog["ui_resolve"]["description"]

        def tool(name, **args):
            result = send([("tools/call", {"name": name, "arguments": args})])[0]["result"]
            assert not result["isError"], result
            return json.loads(result["content"][0]["text"])

        tool("ui_set_style", node=20, style="padding-left: 20px")
        tool("ui_comment", node=10, text="Bolder")
        pending = tool("ui_edits", status="open")
        [change] = pending["edits"]
        [note] = pending["comments"]
        assert change["target"]["named"]["name"] == "Archive"
        assert change["before"] == "12px" and change["after"] == "20px"
        answered = tool("ui_comment", text="Done in toolbar.silk", author="agent", reply=note["id"])
        assert answered["entry"]["thread"] == [{"text": "Done in toolbar.silk", "author": "agent"}]
        resolved = tool("ui_resolve", entries=[change["id"], note["id"]])
        assert [e["status"] for e in resolved["entries"]] == ["resolved", "resolved"]
        assert not resolved["entries"][0]["applied"]
        assert tool("ui_edits", status="open")["open"] == 0
    finally:
        path.unlink(missing_ok=True)
        try:
            assert app.wait(timeout=10) == 0
        except subprocess.TimeoutExpired:
            app.kill()
            app.wait()
            raise
    result = send([("tools/call", {"name": "ui_status"})])[0]["result"]
    assert result["isError"] and result["content"][0]["text"].startswith(f"Could not reach the Silk UI at unix:{path}")
    print("MCP passed against the live retained tree")


def styled(work):
    """A retained app styled by silkui.styled reports its style passes,
    matched rules, frame times and interactions to the live inspector."""
    path = Path(work) / "styled.sock"
    app = subprocess.Popen([BIN / "loom-host-tests"],
                           env=dict(os.environ, INSPECT_TEST_SOCKET=str(path), INSPECT_TEST_APP="styled"))

    def raw(**request):
        out = subprocess.check_output([BIN / "ui-inspect-cli", "--connect", path, "raw", json.dumps(request)],
                                      timeout=10, text=True)
        reply = json.loads(out)
        assert reply["ok"], reply
        return reply

    try:
        until = time.monotonic() + 10
        while not path.exists():
            assert app.poll() is None and time.monotonic() < until, "styled host unavailable"
            time.sleep(.01)
        stats = raw(cmd="stats")
        style = stats["style"]
        assert style["calls"] >= 1 and style["fullPasses"] == 1 and style["matches"] == 5, stats
        assert style["fullCauses"] == {"13": 1}, stats
        assert stats["styledNodes"] == 5 and stats["work"]["style.dirty-cause.13-set-root"] == 1, stats
        text = raw(cmd="inspect", node=30)["text"]
        assert "style base {\n  width: 96px;\n}" in text, text
        assert "rule button from stylesheet specificity 0,0,1 {\n  width: 80px; /* overridden */\n" in text, text
        rules = raw(cmd="styles", node=10)["rules"]
        assert [r["selector"] for r in rules] == [".primary", "button"], rules
        assert rules[1]["declarations"][2] == {"property": "background-color", "value": "#e5e7eb", "overridden": True}
        # Hover restyles one button without a full pass.
        raw(cmd="hover", node=20)
        after = raw(cmd="stats")["style"]
        assert after["passes"] > style["passes"] and after["fullPasses"] == 1, after
        snapshot = subprocess.check_output([BIN / "ui-inspect-cli", "--connect", path, "snapshot", "--styles"],
                                           timeout=10, text=True)
        assert 'label="Archive" [100,12 80x31] background=rgba(209,213,219,1) radius=6' in snapshot, snapshot
        raw(cmd="click", node=20)
        raw(cmd="setStyle", node=30, style="color: red", replace=True)
        replaced = raw(cmd="inspect", node=30)["text"]
        assert "width: 96px; /* overridden */" in replaced and "style base edited, replacing {\n  color: red;\n}" in replaced, replaced
        frames = raw(cmd="frames")
        assert frames["timed"] and frames["count"] >= 3 and frames["frames"][0]["nodes"] == 5, frames
        assert any(f["layoutMs"] > 0 for f in frames["frames"]), frames
        performance = raw(cmd="performance")
        assert performance["startup"]["windowMs"] > 0 and performance["startup"]["firstFrameMs"] > 0, performance
        [click] = [i for i in performance["interactions"] if i["input"] == "press"]
        assert click["target"] == 'button "Archive"' and click["totalMs"] > 0, performance
    finally:
        path.unlink(missing_ok=True)
        try:
            assert app.wait(timeout=10) == 0
        except subprocess.TimeoutExpired:
            app.kill()
            app.wait()
            raise
    print("Style passes, rules and frame times passed against the live styled tree")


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
    if "--live" in sys.argv:
        live(work)
        styled(work)
print("Inspector CLI and MCP passed over Unix and TCP")
