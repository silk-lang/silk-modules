"""Interleave Silk and the original Silk executions against the same adapter and fixtures."""
import argparse
import json
import os
from pathlib import Path
import statistics
import subprocess
import sys

HERE = Path(__file__).resolve().parent
CASES = ("draws", "writes", "binds", "rects10k", "rects100k")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--original", type=Path, required=True, help="release gpu-webgpu-bench executable")
parser.add_argument("--silk", type=Path, default=HERE / ".silk-cache/out/webgpu_bench")
parser.add_argument("--frames", type=int, default=10)
parser.add_argument("--count", type=int, default=10000)
parser.add_argument("--repeats", type=int, default=3)
parser.add_argument("--cases", nargs="+", choices=CASES, default=CASES)
args = parser.parse_args()
if not 1 <= args.frames <= 10000 or not 64 <= args.count <= 1000000:
    parser.error("--frames must be in [1,10000] and --count in [64,1000000]")
if args.repeats < 1:
    parser.error("--repeats must be positive")
programs = {"original": args.original.resolve(strict=True), "silk": args.silk.resolve(strict=True)}
for case in args.cases:
    actual_count = {"rects10k": 10000, "rects100k": 100000}.get(case, args.count)
    env = dict(os.environ, BENCH_CASE=str(CASES.index(case)), BENCH_FRAMES=str(args.frames), BENCH_N=str(args.count))
    samples = {language: [] for language in programs}
    for iteration in range(args.repeats):
        order = ["silk", "original"] if iteration % 2 else ["original", "silk"]
        for language in order:
            proc = subprocess.run([programs[language]], cwd=HERE, env=env, check=True, stdout=subprocess.PIPE)
            row = json.loads(proc.stdout)
            expected = dict(schema=1, language=language, checked=True, workload=case,
                            n=actual_count, frames=args.frames,
                            checksum=16712008635831575701 if case == "writes" else 15506621279517942565)
            if any(row[k] != v for k, v in expected.items()) or row["cpu_ns"] <= 0:
                sys.exit(f"unexpected benchmark output {row!r}")
            samples[language].append(row["cpu_ns"] / args.frames)
            print(json.dumps(row), flush=True)
    medians = {k: statistics.median(v) for k,v in samples.items()}
    summary = "   ".join(f"{k} {medians[k]:.0f} [{min(v):.0f}, {max(v):.0f}]" for k, v in samples.items())
    print(f"{case:10}  ns/frame   {summary}   ratio {medians['silk']/medians['original']:.3f}",
          file=sys.stderr, flush=True)
