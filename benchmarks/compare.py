"""Measure existing -O3 executables. Run silk task bench all both in each checkout first."""
import argparse
import csv
from pathlib import Path
import re
from statistics import median, quantiles
import subprocess
import sys

CASES = {
    "layout": ["grid", "grid_edit", "flex"],
    "fonts": ["ligatures", "marks"],
    "svg": ["icon"],
    "loom": ["unchanged", "rotate", "reverse"],
    "graphics": ["blur", "atlas"],
    "css": ["cascade"],
    "webfonts": ["woff1"],
}
TIME = re.compile(r"ns/run=(\d+)|(\d+) ns\b")


def measure(folder, module, backend):
    program = f"build/{module}/bench-O3-{backend}"
    out = subprocess.check_output([program], cwd=folder, text=True)
    values = [int(a or b) for a, b in TIME.findall(out)]
    if len(values) != len(CASES[module]) or min(values) <= 0:
        raise ValueError(f"Unexpected benchmark output from {folder}/{program}: {out}")
    return values, TIME.sub("_", out)


def compare(before, after, module, backend, pairs):
    # Discard one warmup from each build, then alternate which build runs first.
    _, expected = measure(before, module, backend)
    if measure(after, module, backend)[1] != expected:
        raise ValueError(f"{module} {backend} output differs between versions")
    samples = [[], []]
    for i in range(pairs):
        for version in (i % 2, 1 - i % 2):
            values, result = measure((before, after)[version], module, backend)
            if result != expected:
                raise ValueError(f"{module} {backend} output changed during measurement")
            samples[version].append(values)
    for j, name in enumerate(CASES[module]):
        old, new = [[v[j] for v in group] for group in samples]
        changes = [100 * (y / x - 1) for x, y in zip(old, new)]
        q1, mid, q3 = quantiles(changes, n=4, method="inclusive")
        yield (module, name, backend, median(old), median(new),
               round(q1, 1), round(mid, 1), round(q3, 1))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--pairs", type=int, default=21)
    args = parser.parse_args()
    if args.pairs < 3:
        parser.error("Use at least three pairs")
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("module", "case", "backend", "baseline_ns", "port_ns",
                     "paired_q1_pct", "paired_median_pct", "paired_q3_pct"))
    for module in CASES:
        for backend in ("direct", "llvm"):
            writer.writerows(compare(args.baseline, args.candidate, module, backend, args.pairs))
            sys.stdout.flush()


if __name__ == "__main__":
    main()
