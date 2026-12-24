"""Render the 12 inspector views and check their tree and RGBA channels."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from goldens import HERE, SOURCE, compare


SCENES = (
    "design", "design-edited", "autocomplete", "styles", "styles-edited",
    "events", "program", "frames", "audit", "changes", "docked", "narrow",
)


def render(binary, key, path, *args):
    subprocess.run(
        [binary, key, path.with_suffix(".txt"), path, *args],
        cwd=HERE, check=True, timeout=60,
    )


def timed(binary, output):
    # A timed renderer supplies stacked layout and paint bars. The
    # headless reference cannot supply them, so use an independent input.
    frames = [
        {"frame": 1, "layoutMs": 3.177, "paintMs": 2.52},
        {"frame": 2, "layoutMs": 9.23, "paintMs": 13.103},
        {"frame": 3, "layoutSkipped": True, "paintMs": 0.03},
    ]
    reply = {"ok": True, "timed": True, "slowestMs": 22.333, "averageMs": 8.349, "frames": frames}
    stats = {"ok": True, "frame": 509, "nested": {"count": 12, "skipped": False, "ms": 0.03125}}
    wire = output / "timed.jsonl"
    wire.write_text(json.dumps(stats) + "\n" + json.dumps(reply) + "\n")
    render(binary, "frames", output / "timed.png", wire)
    trace = (output / "timed.txt").read_text()
    for part in ('text "over 16.7 ms"', "3 frames  ·  slowest 22.33 ms  ·  average 8.35 ms",
                 'text "nested count"', 'text "nested skipped"', 'text "no"', 'text "0.03125"'):
        if part not in trace:
            raise ValueError(f"timed frame trace missing {part}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE / "devtools/tests/goldens")
    parser.add_argument("--binary", type=Path, default=HERE / ".silk-cache/out/inspector")
    parser.add_argument("--wire", type=Path, default=HERE / "frames.jsonl")
    parser.add_argument("--strict", action="store_true", help="enforce the upstream per-channel tolerance of two")
    parser.add_argument("--exact", action="store_true", help="require identical decoded RGBA values")
    args = parser.parse_args()
    passed = True
    with tempfile.TemporaryDirectory() as output:
        binary = args.binary.resolve()
        subprocess.run([binary, "--check"], cwd=HERE, check=True, timeout=60)
        # Live measurements are host-dependent. Assert actual node, glyph
        # and draw counts independently of the remote reference replay.
        live = Path(output) / "live.png"
        render(binary, "frames", live)
        rows = live.with_suffix(".txt").read_text().split('testId="stats"', 1)[1]
        rows = rows.split('testId="inspector"', 1)[0].splitlines()
        values = [r.split('"')[1] for r in rows if r.strip().startswith('text "')]
        stats = dict(zip(values[::2], map(int, values[1::2]), strict=True))
        if (stats["nodes"] != 45 or stats["targets"] < 1 or stats["frame"] < 1 or
                stats["glyphs"] < 1 or stats["primitives"] <= stats["glyphs"]):
            raise ValueError(f"invalid live frame counters {stats}")
        print(f"Live frame counters {stats}")
        timed(binary, Path(output))
        for key in SCENES:
            path = Path(output) / f"devtools-{key}.png"
            wire = [args.wire.resolve()] if key == "frames" else []
            render(binary, key, path, *wire)
            passed &= compare(key, path, args.source, 0 if args.exact else 2)
    if (args.strict or args.exact) and not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
