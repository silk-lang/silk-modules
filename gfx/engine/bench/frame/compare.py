"""Interleave the original Silk and Silk studio frame loops and print median times.

Each program prints `name wall-ns cpu-ns checksum` per workload. The final
frames are compared pixel by pixel with the tolerance of the original Silk golden
fixtures: at most 1.5% of pixels may differ by more than 4 in a channel.
"""
import os
from pathlib import Path
import statistics
import subprocess
import sys
import tempfile

cache = Path(__file__).parent.resolve() / ".silk-cache"
programs = {
    "original": next((cache / "original/build").glob("*/release/gfx-engine-frame-bench")),
    "silk": cache / "out/gfx_engine_frame_bench",
}
runs = int(os.environ.get("GFX_BENCH_RUNS", "6"))
samples = {name: {} for name in programs}
quiet = {"stderr": subprocess.DEVNULL}
for trial in range(runs):
    for name in (("original", "silk") if trial % 2 == 0 else ("silk", "original")):
        out = subprocess.run([programs[name]], check=True, stdout=subprocess.PIPE, text=True, **quiet).stdout
        for line in out.splitlines():
            work, wall, cpu, _ = line.split()
            samples[name].setdefault(work, []).append((int(wall), int(cpu)))

with tempfile.TemporaryDirectory() as tmp:
    dump = Path(tmp) / "silk.rgba"
    subprocess.run([programs["silk"]], check=True, stdout=subprocess.DEVNULL, env={**os.environ, "GFX_BENCH_DUMP": str(dump)}, **quiet)
    silk = dump.read_bytes()
    original = bytes.fromhex(subprocess.run([programs["original"], "dump"], check=True, stdout=subprocess.PIPE, text=True, **quiet).stdout.splitlines()[-1])
pixels = len(original) // 4
worst = [max(abs(original[i * 4 + k] - silk[i * 4 + k]) for k in range(4)) for i in range(pixels)]
off = sum(1 for d in worst if d > 4)
print(f"final frame: {sum(1 for d in worst if d)} of {pixels} pixels differ, largest channel difference {max(worst)}")
failed = len(original) != len(silk) or off * 1000 > pixels * 15

print(f"{'workload':<18}{'Original wall':>11}{'Silk wall':>11}{'Original CPU':>11}{'Silk CPU':>11}{'Silk/original CPU':>14}")
for work in samples["original"]:
    sw, sc = (statistics.median(v) / 1e6 for v in zip(*samples["original"][work]))
    vw, vc = (statistics.median(v) / 1e6 for v in zip(*samples["silk"][work]))
    print(f"{work:<18}{sw:>11.2f}{vw:>11.2f}{sc:>11.2f}{vc:>11.2f}{vc / sc:>14.2f}")
sys.exit(1 if failed else 0)
