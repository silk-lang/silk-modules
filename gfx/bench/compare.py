"""Interleave the original Silk and Vel workloads and print median times.

Each program prints `name wall-ns cpu-ns checksum` once per workload. Integer
checksums must match exactly. Checksums that hold a float mean are compared
as floats.
"""
import os
from pathlib import Path
import statistics
import struct
import subprocess
import sys

cache = Path(__file__).parent.resolve() / ".vel-cache"
programs = {
    "original": next((cache / "original/build").glob("*/release/gfx-bench")),
    "vel": cache / "out/gfx_bench",
}
# The mean of many f32 values, stored as its bit pattern.
FLOAT_SUMS = {"tracks", "spring", "matrices", "scene-update"}
# Checksums compared within a relative tolerance. Extrusion triangle counts
# now match the original Silk exactly.
LOOSE = {}
runs = int(os.environ.get("GFX_BENCH_RUNS", "8"))
samples = {name: {} for name in programs}
sums = {name: {} for name in programs}
for trial in range(runs):
    for name in (("original", "vel") if trial % 2 == 0 else ("vel", "original")):
        out = subprocess.run([programs[name], *sys.argv[1:]], check=True, stdout=subprocess.PIPE, text=True).stdout
        for line in out.splitlines():
            work, wall, cpu, checksum = line.split()
            samples[name].setdefault(work, []).append((int(wall), int(cpu)))
            sums[name][work] = int(checksum)


def as_float(bits):
    return struct.unpack("<f", struct.pack("<I", bits))[0]


failed = False
print(f"{'workload':<16}{'Original wall':>11}{'Vel wall':>11}{'Original CPU':>11}{'Vel CPU':>11}{'Vel/original CPU':>14}")
for work in samples["original"]:
    if work not in samples["vel"]:
        continue
    a, b = sums["original"][work], sums["vel"][work]
    if work in FLOAT_SUMS:
        x, y = as_float(a), as_float(b)
        same = abs(x - y) <= 1e-4 * max(1.0, abs(x))
    elif work in LOOSE:
        same = abs(a - b) <= LOOSE[work] * max(a, b)
    else:
        same = a == b
    if not same:
        failed = True
        print(f"{work}: checksum mismatch, the original Silk {a} and Vel {b}")
    sw, sc = (statistics.median(v) / 1e6 for v in zip(*samples["original"][work]))
    vw, vc = (statistics.median(v) / 1e6 for v in zip(*samples["vel"][work]))
    print(f"{work:<16}{sw:>11.2f}{vw:>11.2f}{sc:>11.2f}{vc:>11.2f}{vc / sc:>14.2f}")
sys.exit(1 if failed else 0)
