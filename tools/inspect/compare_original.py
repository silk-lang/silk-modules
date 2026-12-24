"""Compares the Silk inspector clients with the original Silk's ui-inspect-cli and ui-inspect-mcp.

Usage: python3 tools/inspect/compare_original.py ORIGINAL_BIN_DIR [SILK_BIN_DIR]

Build the originals with `silk build --manifest-path modules/inspect/cli/silk.toml` and
`silk build --manifest-path modules/inspect/mcp/silk.toml` in the silk-ui checkout. Both
clients talk to the same scripted app. The script prints each case whose exit code, output,
written files or request lines differ. Capture timings and image data are masked, because
they depend on the clock."""

import base64, hashlib, json, os, re, shlex, socketserver, struct, subprocess, sys, tempfile, threading, time, zlib
from pathlib import Path

def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
def png(w, h, color=b"\x18\x78\x78\xff"):
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress((b"\0" + color * w) * h)) + chunk(b"IEND", b""))

NODE = {"id": 20, "kind": "box", "role": "button", "name": "Archive", "testId": "arch"}
REPLIES = {
 "hello": {"ok": True, "protocol": 2, "extensions": [
    {"id": "silk-ui", "version": "0.1.0", "commands": ["messages", "model", "do it"], "topics": ["messages"],
     "tools": [{"command": "model", "title": "Model", "description": "The model.", "readOnly": True, "inputSchema": {"type": "object", "properties": {"seq": {"type": "integer"}}, "x": 1.50}}],
     "panels": [{"id": "msgs", "title": "Messages", "data": "messages"}, {"id": "v", "title": "View", "view": "panel"}]},
    {"id": "bare", "version": "1"}]},
 "frames": {"ok": True, "frames": [{"frame": 3, "layoutMs": 1.5, "layoutSkipped": True, "paintMs": 0.25, "repainted": 2, "replayed": 1, "primitives": 10, "glyphs": 40},
                                    {"frame": 4, "layoutMs": 2, "paintMs": 1, "repainted": 0, "replayed": 0, "primitives": 3}],
            "slowestMs": 2, "averageMs": 1.25, "count": 2},
 "performance": {"ok": True, "startup": {"windowMs": 12.5, "gpuMs": 3, "firstFrameMs": 40}, "memoryBytes": 123456,
     "interactions": [{"frame": 9, "totalMs": 120.5, "handleMs": 100, "layoutMs": 10, "paintMs": 10.5, "input": "click", "target": "button \"Archive\""}], "slow": 1},
 "edits": {"ok": True, "edits": [{"id": 1, "kind": "edit", "status": "open", "state": "base", "property": "padding-left", "before": "12px", "after": "20px", "applied": True,
                                   "target": {"element": NODE, "named": NODE}},
                                  {"id": 3, "kind": "edit", "status": "open", "state": "hover", "property": "color", "before": "", "after": "red", "applied": False,
                                   "target": {"element": {"id": 21, "kind": "text"}, "named": NODE}}],
           "comments": [{"id": 2, "kind": "comment", "status": "resolved", "text": "Too tight", "author": "julia", "target": {"element": NODE},
                         "thread": [{"text": "agreed", "author": "bob"}, {"text": "fixed"}]},
                        {"id": 4, "kind": "comment", "status": "open", "text": "app-wide", "target": {}}], "open": 3, "seq": 4},
 "audit": {"ok": True, "issues": [{"rule": "name", "node": NODE, "message": "a button has no name"},
                                   {"rule": "contrast", "node": {"id": 5, "kind": "text"}, "message": "low contrast"}], "count": 2, "checked": 40},
 "snapshot": {"ok": True, "text": "box #1\n  text #2 \"hi\"\n"},
 "inspect": {"ok": True, "text": "box button \"Archive\" #20\n"},
 "screenshot": {"ok": True, "png": base64.b64encode(png(4, 3)).decode(), "width": 4, "height": 3, "scale": 1, "frame": 7},
 "stats": {"ok": True, "nodes": 4, "frame": 3, "layout": {"passes": 1, "fullLayouts": 2, "sizeProbes": 1, "cacheHits": 3, "reusedLayouts": 0},
           "style": {"resolves": 5, "fullPasses": 1, "fullCauses": {"adoptSheet": 1}}, "work": {"style.resolves": 5, "layout.passes": 1}},
 "styles": {"ok": True, "node": NODE, "states": ["hover"], "computed": [{"property": "color", "value": "rgb(0, 0, 255)"}],
            "rules": [{"selector": "button", "sheet": "app.css", "specificity": [0, 0, 1],
                       "declarations": [{"property": "color", "value": "red", "overridden": True}, {"property": "padding", "value": "4px", "important": True}]}]},
}

class App(socketserver.StreamRequestHandler):
    def handle(self):
        line = self.rfile.readline()
        with open(self.server.log, "a") as f:
            f.write(line.decode("utf-8", "replace").rstrip("\n") + "\n")
        try:
            m = json.loads(line)
        except Exception:
            self.wfile.write(b'{"ok":false,"error":"invalid JSON"}\n'); return
        if not isinstance(m, dict):
            return
        cmd = m.get("cmd", "")
        if cmd == "wait":
            self.server.waits += 1
            ans = {"ok": False, "pending": True} if self.server.waits % 3 else {"ok": True, "node": NODE}
            if m.get("testId") == "never": ans = {"ok": False, "pending": True}
        elif cmd == "garbage":
            self.wfile.write(b"not json\n"); return
        elif cmd in REPLIES:
            ans = dict(REPLIES[cmd])
        elif cmd == "fail":
            ans = {"ok": False, "error": "it broke"}
        elif cmd == "failsilent":
            ans = {"ok": False}
        else:
            ans = {"ok": True, "echo": cmd}
        if "id" in m: ans = {"id": m["id"], **ans}
        self.wfile.write((json.dumps(ans, separators=(",", ":")) + "\n").encode())


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True


class Fake:
    """A fresh scripted app per run, so that wait counters start equal."""
    def __init__(self, path, log):
        self.path, self.log, self.server = path, log, None

    def __enter__(self):
        if os.path.exists(self.path):
            os.unlink(self.path)
        self.server = Server(self.path, App)
        self.server.log, self.server.waits = self.log, 0
        open(self.log, "w").close()
        threading.Thread(target=self.server.serve_forever, args=(.01,), daemon=True).start()
        return self

    def __exit__(self, *_):
        self.server.shutdown()
        self.server.server_close()


CLI_CASES = """
hello
extensions
extensions --json
frames
frames --since 3 --limit 2
performance
edits
edits --status open --kind edit --since 2
audit
audit --role button
snapshot
snapshot --styles
snapshot out.txt
inspect --role button --name Archive
inspect --json
query --role button --exact --limit 3
pick 10 20
pick 10
pick a b
highlight 1 2 3
highlight
highlight --role button
highlight x
screenshot shot.png
screenshot
screenshot shot.png --test-id arch
click --node 3 --count 2 --modifiers shift,control
click --x 1.5 --y -2
hover --text hi
scroll --dy 40 --dx -3
press Enter --code Enter
press
key a --phase down
type "hello world"
type
wait --test-id arch
wait --test-id never --timeout 300
wait --gone --text x
stats
set-style "padding: 4px" --state hover --replace
set-style
reset-styles --state hover --property color
comment "Too tight" --author julia --reply 3
comment
resolve 1 2
resolve
resolve x
resolve 1 --reopen
pick-mode
pick-mode on
pick-mode off
pick-mode maybe
raw {"cmd":"stats","id":9}
raw
raw notjson
raw [1,2]
silk-ui.messages --since 4
silk-ui.model --seq 6 --flavor nvda --flag true --num 3.5
fail
failsilent
garbage
nosuch --bogus 1
stats --bogus
stats --node x
stats --timeout abc
stats extra
--json
--connect
click --node
--noconnect stats
ENV stats
--noconnect --connect tcp:x stats
--noconnect --connect tcp:1 stats
--noconnect --connect /nonexistent/sock stats
capture seq.png --count 2 --interval 20 --columns 2 --tile-width 160
capture seq.png --count 99
capture
"""


def mask(text):
    text = re.sub(r'elapsedMs\\?":\d+', 'elapsedMs":N', text)
    return re.sub(r'"data":"[A-Za-z0-9+/=]{200,}"', '"data":"PNG"', text)


def run_cli(binary, args, work, sock, log):
    env = dict(os.environ)
    env.pop("SILK_UI_INSPECT", None)
    if args and args[0] == "ENV":
        env["SILK_UI_INSPECT"] = sock
        args = args[1:]
    elif "--noconnect" in args:
        args = [a for a in args if a != "--noconnect"]
    else:
        args = ["--connect", sock] + args
    for f in os.listdir(work):
        os.unlink(os.path.join(work, f))
    with Fake(sock, log):
        p = subprocess.run([binary] + args, cwd=work, capture_output=True, env=env, timeout=60)
    files = {f: hashlib.sha1(open(os.path.join(work, f), "rb").read()).hexdigest()[:8]
             for f in sorted(os.listdir(work)) if not f.endswith(".png")}
    return p.returncode, mask(p.stdout.decode(errors="replace")), p.stderr.decode(errors="replace"), open(log).read(), files


def rpc(i, method, params=None):
    m = {"jsonrpc": "2.0", "id": i, "method": method}
    if params is not None:
        m["params"] = params
    return json.dumps(m)


def call(i, name, args=None):
    p = {"name": name}
    if args is not None:
        p["arguments"] = args
    return rpc(i, "tools/call", p)


MCP_SESSIONS = {
    "extension call before tools/list": [call(1, "silk-ui_model", {"seq": 6}), call(2, "nope_tool")],
    "protocol and tools": [
        rpc(1, "initialize", {"protocolVersion": "2024-11-05"}), rpc(2, "initialize", {"protocolVersion": "1999"}),
        '{"jsonrpc":"2.0","method":"notifications/initialized"}', rpc(3, "ping"), rpc("s", "nosuch"), "not json",
        '{"jsonrpc":"2.0","id":7}', rpc(8, "tools/list"), call(9, "ui_snapshot", {"role": "button", "x": 1.50, "s": "a\u00e9\n"}),
        call(10, "ui_inspect"), call(11, "ui_stats"), call(12, "ui_status"), call(13, "ui_screenshot", {"maxWidth": 2}),
        call(14, "ui_click", {"node": 3, "modifiers": ["shift"]}), call(15, "ui_wait", {"testId": "arch"}),
        call(16, "ui_wait", {"testId": "never", "timeout": 120}), call(17, "ui_click", [1]), call(18, "ui_capture", {"count": 99}),
        call(19, "ui_capture", {"count": 2, "intervalMs": 16, "tileWidth": 160}), call(20, "silk-ui_do_it", {"x": True}),
        call(21, "ui_type", None), rpc(22, "tools/call", {}), call(23, "ui_edits", {"status": "open"}),
        '{"jsonrpc":"2.0","id":{"a":1},"method":"ping"}', '{"jsonrpc":"2.0","id":null,"method":"ping"}',
        '{"jsonrpc":"2.0","id":24,"method":"tools/call","params":{"name":"ui_query","arguments":{"cmd":"x","id":4,"limit":2}}}'],
    "styles, stats, frames and performance": [
        call(1, "ui_styles", {"testId": "arch", "states": ["hover"]}), call(2, "ui_stats", {"node": 20}), call(3, "ui_frames", {"since": 3}),
        call(4, "ui_performance"), call(5, "ui_snapshot", {"styles": True})],
    # Both drivers drop a last line that has no newline.
    "last line without a newline": [rpc(1, "ping"), rpc(2, "ping")],
}
UNTERMINATED = {"last line without a newline"}


def run_mcp(binary, lines, connect, sock, log, end="\n"):
    with Fake(sock, log):
        p = subprocess.run([binary, "--connect", connect], input="\n".join(lines) + end, capture_output=True,
                           text=True, timeout=60)
    return p.returncode, mask(p.stdout).splitlines(), p.stderr, open(log).read().splitlines()


def show(label, x, y):
    if isinstance(x, list):
        for i in range(max(len(x), len(y))):
            a = x[i] if i < len(x) else ""
            b = y[i] if i < len(y) else ""
            if a != b:
                k = next((j for j in range(min(len(a), len(b))) if a[j] != b[j]), min(len(a), len(b)))
                print(f"  {label}[{i}] at {k}\n    original: {a[max(0, k - 120):k + 120]!r}\n    silk : {b[max(0, k - 120):k + 120]!r}")
    else:
        print(f"  {label}\n    original: {x!r}\n    silk : {y!r}")


def main():
    original = Path(sys.argv[1]).resolve()
    silk = Path(sys.argv[2] if len(sys.argv) > 2 else ".silk-cache/out").resolve()
    bad = total = 0
    with tempfile.TemporaryDirectory() as tmp:
        sock, log, work = tmp + "/app.sock", tmp + "/log", tmp + "/work"
        os.mkdir(work)
        for case in [c for c in CLI_CASES.splitlines() if c.strip() and not c.startswith("#")]:
            total += 1
            args = shlex.split(case)
            a = run_cli(str(original / "ui-inspect-cli"), args, work, sock, log)
            b = run_cli(str(silk / "ui-inspect-cli"), args, work, sock, log)
            if a != b:
                bad += 1
                print("CLI differs:", case)
                for label, x, y in zip(["exit", "stdout", "stderr", "requests", "files"], a, b):
                    if x != y:
                        show(label, x, y)
        for name, lines in MCP_SESSIONS.items():
            for connect in [sock, tmp + "/absent.sock"]:
                total += 1
                end = "" if name in UNTERMINATED else "\n"
                a = run_mcp(str(original / "ui-inspect-mcp"), lines, connect, sock, log, end)
                b = run_mcp(str(silk / "ui-inspect-mcp"), lines, connect, sock, log, end)
                if a != b:
                    bad += 1
                    print("MCP differs:", name, connect)
                    for label, x, y in zip(["exit", "stdout", "stderr", "requests"], a, b):
                        if x != y:
                            show(label, x, y)
    print(f"{total - bad} of {total} cases match the original Silk")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
