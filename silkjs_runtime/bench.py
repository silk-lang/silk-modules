#!/usr/bin/env python3
"""Measure startup and runtime costs with reproducible builds and matched output."""
import argparse
import os
from pathlib import Path
import resource
import shutil
import statistics
import subprocess
import tempfile
import time

PACKAGE = Path(__file__).resolve().parent
VARIANTS = {
    "source": ["--cfg", "silkjsSourcePrelude", "--cfg", "silkjsLinearFields"],
    "image": ["--cfg", "silkjsLinearFields"],
    "default": [],
}
CASES = {
    "startup": ["-p", "1 + 1"],
    "buffer": ["-p", 'Buffer.from("hello").toString("base64")'],
    "object": [
        "-e",
        "const o = {}; for(let i=0;i<96;i++) o['field'+i]=i;"
        "let sum=0; for(let i=0;i<20000;i++) sum+=o.field90+o.field95; console.log(sum)",
    ],
    "array": [
        "-e",
        "const v=[1,2,3,4]; let sum=0;"
        "for(let i=0;i<20000;i++) sum+=v[i&3]; console.log(sum)",
    ],
}


def compile_variants(silk, backend, directory):
    subprocess.run([silk, "run", "--target", "silkjs-image", "--backend=direct", "--", "--check"],
                   cwd=PACKAGE, check=True)
    programs = {}
    for kind, flags in VARIANTS.items():
        cmd = [silk, "build", "--target", "silkjs", f"--backend={backend}", "-O3", *flags]
        subprocess.run(cmd, cwd=PACKAGE, check=True)
        programs[kind] = directory / kind
        shutil.copy2(PACKAGE / ".silk-cache/out/silkjs", programs[kind])
    print(backend, "executable bytes", {k: v.stat().st_size for k, v in programs.items()}, flush=True)
    return programs


def child_ms():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return (usage.ru_utime + usage.ru_stime) * 1000


def measure(programs, name, args, trials):
    wall = {k: [] for k in programs}
    cpu = {k: [] for k in programs}
    order = list(programs)
    expected = None
    # Warm each executable, then rotate its position to balance load changes.
    for i in range(-1, trials):
        offset = i % len(order)
        for key in order[offset:] + order[:offset]:
            start_cpu = child_ms()
            start = time.monotonic_ns()
            result = subprocess.run([programs[key], *args], cwd=PACKAGE, check=True,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            duration = (time.monotonic_ns() - start) / 1e6
            used = child_ms() - start_cpu
            output = (result.stdout, result.stderr)
            if expected is None:
                expected = output
            elif output != expected:
                raise RuntimeError(f"{name} produced different output in {key}")
            if i >= 0:
                wall[key].append(duration)
                cpu[key].append(used)
    for label, series in [("wall", wall), ("cpu", cpu)]:
        print(name, f"median {label} ms", {k: round(statistics.median(v), 3) for k, v in series.items()},
              flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trials", type=int, default=15)
    parser.add_argument("--backend", choices=["direct", "llvm", "both"], default="both")
    parser.add_argument("--runtime-tests", type=Path, help="directory of trusted upstream runtime tests")
    args = parser.parse_args()
    if args.trials < 1:
        parser.error("trials must be positive")
    silk = os.environ.get("SILK", "silk")
    with tempfile.TemporaryDirectory() as tmp:
        for backend in (["direct", "llvm"] if args.backend == "both" else [args.backend]):
            programs = compile_variants(silk, backend, Path(tmp))
            for name, case in CASES.items():
                measure(programs, name, case, args.trials)
            if args.runtime_tests:
                test = args.runtime_tests.resolve() / "buffer-codecs-smoke.cjs"
                measure(programs, "codecs", [test], args.trials)


if __name__ == "__main__":
    main()
