"""Run from the repo root. ORIGINAL_SILKC selects the original Silk compiler, SILK selects Silk."""
from pathlib import Path
import os
import random
import resource
import shutil
import statistics
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parent
modules = Path(sys.argv[1] if len(sys.argv) > 1 else "../modules").resolve()
silk = Path(shutil.which(os.environ.get("SILK", "silk"))).resolve()
original = Path(shutil.which(os.environ.get("ORIGINAL_SILKC", "silkc"))).resolve()
source = modules / "silkjs/modules/runtime/silkhttp/src/ext/http1.silk"
with tempfile.TemporaryDirectory() as work:
    tmp = Path(work)
    (tmp / "src").mkdir()
    (tmp / "silk.toml").write_text('[package]\nname = "http-parser-bench"\nversion = "1.0.0"\n')
    (tmp / "src/main.silk").write_bytes(source.read_bytes() + b"\n" + (root / "bench.silk.in").read_bytes())
    subprocess.run([original, "build", "--release", "--ignore-silk-version"], cwd=tmp, check=True)
    programs = {"Original": next(tmp.glob("build/*/release/http-parser-bench"))}
    pkg = root.parent / "silkjs_llhttp"
    for backend in ("direct", "llvm"):
        for target in ("bench", "bench-silk"):
            subprocess.run([silk, "build", "--target", target, "--backend=" + backend, "-O3"], cwd=pkg, check=True)
            label = backend + (" llhttp" if target == "bench" else " Silk")
            programs[label] = shutil.copy2(pkg / ".silk-cache/out" / target, tmp / label)
    rng = random.Random(67)
    timings = {k: [] for k in programs}
    for i in range(10):
        order = list(programs)
        rng.shuffle(order)
        for k in order:
            before = resource.getrusage(resource.RUSAGE_CHILDREN)
            subprocess.run([programs[k]], check=True)
            after = resource.getrusage(resource.RUSAGE_CHILDREN)
            if i:
                timings[k].append((after.ru_stime + after.ru_utime - before.ru_stime - before.ru_utime) * 1000)
    for k, samples in timings.items():
        print(f"{k:16} {statistics.median(samples):8.2f} ms CPU for 500000 messages")
