#!/usr/bin/env python3
"""Medians per app and scene from a cpu.jsonl written by xbench_silk.py, as Markdown tables.

  python3 runner/table.py [results/cpu.jsonl] [--session SESSION]

Rows: first paint (ms), each driver's wall ms/frame and CPU ms/frame, each mark's memory (MB, PSS).
Only the last session in the file is used unless --session names one.
"""
import json
import os
import statistics
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    args = sys.argv[1:]
    session = None
    if "--session" in args:
        i = args.index("--session")
        session = args[i + 1]
        del args[i:i + 2]
    path = args[0] if args else os.path.join(HERE, "results", "cpu.jsonl")
    recs = [json.loads(l) for l in open(path) if l.strip()]
    session = session or recs[-1]["session"]
    recs = [r for r in recs if r["session"] == session]
    apps = list(dict.fromkeys(r["app"] for r in recs))
    scenes = list(dict.fromkeys(r["scene"] for r in recs))
    print(f"session {session}, {len(recs)} runs; medians over runs\n")
    for scene in scenes:
        rows = {}

        def put(key, app, value):
            rows.setdefault(key, {}).setdefault(app, []).append(value)

        for r in recs:
            if r["scene"] != scene:
                continue
            app = r["app"]
            if r.get("first_paint_ms") is not None:
                put("first paint ms", app, r["first_paint_ms"])
            for name, d in r["drivers"].items():
                put(f"{name} ms/frame", app, d["frame_ms"])
                put(f"{name} cpu ms/frame", app, d["cpu_ms_per_frame"])
                put(f"{name} frames", app, d["frames"])
            for name, m in r["marks"].items():
                put(f"mem {name} MB", app, m.get("pss", 0) / 1048576)
            ff = r.get("original_first_frame")
            if ff:
                put("nodes", app, ff["nodes"])
        print(f"### {scene}\n")
        print("| | " + " | ".join(apps) + " |")
        print("|---|" + "---:|" * len(apps))
        for key, per in rows.items():
            cells = []
            for app in apps:
                v = per.get(app)
                if not v:
                    cells.append("")
                    continue
                m = statistics.median(v)
                cells.append(f"{m:.0f}" if key in ("nodes",) or key.endswith("frames") else
                             f"{m:.0f}" if key.startswith("first") else f"{m:.1f}" if key.startswith("mem") else f"{m:.2f}")
            print(f"| {key} | " + " | ".join(cells) + " |")
        print()


if __name__ == "__main__":
    main()
