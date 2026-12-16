"""Drive the Todo app over its live inspector transport before opening DevTools."""
import base64
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import zlib
import json
import socket
import sys
import time


def picture(reply):
    data = base64.b64decode(reply["png"],validate=True)
    assert data.startswith(b"\x89PNG\r\n\x1a\n")
    width, height = struct.unpack_from(">II", data, 16)
    assert (width,height) == (reply["width"],reply["height"])
    assert width > 0 and height > 0
    compressed = bytearray()
    at = 8
    while at < len(data):
        size = struct.unpack_from(">I",data,at)[0]
        chunk = data[at+4:at+size+8]
        assert zlib.crc32(chunk) == struct.unpack_from(">I",data,at+size+8)[0]
        if chunk[:4] == b"IDAT":
            compressed += chunk[4:]
        at += size+12
    raw = zlib.decompress(compressed)
    assert len(raw) == height*(1+4*width)
    assert len(set(raw)) > 8, "blank screenshot"


def embedded(binary):
    for mode in ("window","dock"):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "app.sock"
            env = dict(os.environ,SILK_UI_INSPECT=str(path),SILK_UI_DEVTOOLS=mode)
            with subprocess.Popen([binary],env=env) as app:
                try:
                    for _ in range(500):
                        assert app.poll() is None, (mode,app.returncode)
                        if path.is_socket():
                            break
                        time.sleep(.02)
                    main(str(path),mode)
                finally:
                    app.terminate()


def main(path, mode=None):
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(8)
        client.connect(path)
        stream = client.makefile("rb")

        def command(cmd, **args):
            wire = json.dumps(dict(id=1, cmd=cmd, **args)) + "\n"
            client.sendall(wire.encode())
            reply = json.loads(stream.readline())
            assert reply["ok"], reply
            return reply

        def wait(phrase, present):
            reply = command("wait", name=phrase, exact=True, gone=not present, timeout=2500)
            assert (reply["node"] is not None) == present and "waited" in reply, reply

        hello = command("hello", protocol=3)
        assert len(hello["roots"]) == 1
        assert len(hello["hidden"]) == int(mode is not None)
        assert command("roots")["hidden"] == hello["hidden"]
        if mode == "dock":
            assert 0 < hello["height"] < 300
        text = command("snapshot")["text"]
        assert "Add" in text and "DevTools" not in text and "element-" not in text
        assert command("query", testId="element-1")["count"] == 0
        assert command("inspect", testId="draft")["node"]["name"] == "New todo"
        assert command("query", testId="DRAFT")["count"] == 0
        assert command("query", testId="RAF", exact=False)["count"] == 1
        assert command("query", testId="footer")["count"] == 1
        items = command("inspect", query={"testId": "items"})["node"]
        assert items["role"] == "list"
        assert command("query", within=items["id"], role="checkbox", name="Buy milk")["count"] == 1
        wait("Buy milk", True)
        add = dict(role="button", name="Add", exact=True)
        assert command("query", **add)["count"] == 1
        probe = command("inspect", **add)
        assert probe["radius"] == 6 and probe["box"]["border-top-width"] == 1, probe
        assert probe["box"]["padding-left"] == 10 and probe["box"]["content-width"] == 35, probe
        command("setStyle", **add, style="padding: 4px 14px")
        assert command("inspect", **add)["box"]["padding-left"] == 14
        command("setStyle", **add, style="gap: 8px")
        assert command("inspect", **add)["box"]["column-gap"] == 8
        command("setStyle", **add, style="border-radius: 7px")
        edits = command("edits", kind="edit", status="open")["entries"]
        assert [(e["property"], e["after"]) for e in edits] == [
            ("padding", "4px 14px"), ("gap", "8px"), ("border-radius", "7px")
        ], edits
        assert all(e["applied"] and e["node"] == probe["node"]["id"] for e in edits)
        assert command("resetStyles", **add)["removed"] == 3
        assert command("inspect", **add)["box"] == probe["box"]
        audit = command("audit")
        assert audit["checked"] > 0 and audit["count"] == len(audit["issues"])
        before = command("events")["next"]
        target = command("pick", **add)
        command("click", query={"testId": "add"})
        wait("Task 4", True)
        history = command("events", since=before - 1)
        events = history["events"]
        assert [e["seq"] for e in events] == list(range(before, history["next"]))
        clicks = [e for e in events if e["kind"] == "click"]
        assert len(clicks) == 1 and clicks[0]["target"] == clicks[0]["path"][-1]
        assert target["node"] in clicks[0]["path"] and target["path"][0] == clicks[0]["path"][0]
        assert command("events", since=history["next"] - 1)["events"] == []
        assert command("events", limit=1)["events"] == events[-1:]
        screenshot = command("screenshot")
        picture(screenshot)
        assert screenshot["width"] == hello["width"] and screenshot["height"] == hello["height"]
        crop = command("screenshot", testId="add")
        picture(crop)
        assert crop["width"] == 57 and crop["height"] == 30, (crop["width"],crop["height"])
        thumb = command("screenshot", maxWidth=128)
        picture(thumb)
        assert thumb["width"] == 128
        if mode:
            time.sleep(.5)
            frame = command("stats")["frame"]
            time.sleep(1)
            assert frame == command("stats")["frame"], "idle app drew more frames"
            # A remote Program view must wake the idle app, preserve its
            # own node ids, and route restore actions back to the journal.
            topic = "silk-ui.view.program"

            def panel(seq):
                batch = json.loads(stream.readline())
                assert batch["event"] == topic and batch["format"] == 1, batch
                assert batch["seq"] == seq and batch["reset"] == (seq == 1)
                assert batch["frame"] > frame
                return batch["mutations"]

            def action(target):
                event = dict(kind="click", target=target, path=[1, target])
                return command("viewEvents", topic=topic, events=[event])["queued"]

            assert action(11) == 0
            command("subscribe", topics=[topic])
            initial = panel(1)
            assert any(m["op"] == "listeners" and m["id"] == 11 for m in initial)
            assert action(11) == 1
            delta = panel(2)
            assert any(m["op"] == "text" and m["value"] == "Return here" for m in delta)
            assert action(4) == 1
            panel(3)
            command("unsubscribe", topics=[topic])
            assert action(11) == 0
            wait("Task 4", False)
            print("Embedded DevTools passed",mode,"isolation, idle, screenshot and replay checks")
            return
        command("click", role="button", name="Done", exact=True)
        wait("Buy milk", False)
        wait("Write the F2 runtime", True)
        command("silk-ui.restore", seq=1)
        wait("Buy milk", True)
        wait("Task 4", False)
        command("click", **add)
        wait("Task 4", True)
        command("click", role="button", name="Delete", exact=True)
        wait("Buy milk", False)
        deleted = command("silk-ui.messages")["messages"][-1]["seq"]
        command("click", **add)
        wait("Task 5", True)
        command("silk-ui.restore", seq=deleted)
        wait("Task 5", False)
        command("click", **add)
        wait("Task 5", True)
        command("click", testId="add", count=2)
        wait("Task 7", True)
        print("Todo inspector passed query, click, filter, deletion and stable IDs across restore")


if __name__ == "__main__":
    if sys.argv[1] == "--embedded":
        embedded(sys.argv[2])
    else:
        main(sys.argv[1])
