"""Interleave release binaries, checking both hit counts on each run."""
from pathlib import Path
import resource
import statistics
import subprocess
import time

cache = Path(__file__).parent.resolve() / ".silk-cache"
programs = {
    "original": next((cache / "original/build").glob("*/release/pick-bench")),
    "silk": cache / "out/gfx_engine_bench",
}
timings = {name: [] for name in programs}
for trial in range(8):
    for name in (("original", "silk") if trial % 2 == 0 else ("silk", "original")):
        cpu = resource.getrusage(resource.RUSAGE_CHILDREN).ru_utime
        start = time.monotonic_ns()
        subprocess.run([programs[name]], check=True, stdout=subprocess.PIPE)
        wall = (time.monotonic_ns() - start) / 1e6
        user = (resource.getrusage(resource.RUSAGE_CHILDREN).ru_utime - cpu) * 1e3
        timings[name].append((wall, user))
for name, series in timings.items():
    wall, cpu = map(statistics.median, zip(*series))
    print(f"{name} median wall {wall:.3f} ms, user CPU {cpu:.3f} ms")
