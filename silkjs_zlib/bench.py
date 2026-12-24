"""Run the same three codec operations in rotating process order (POSIX)."""
import argparse
import json
from pathlib import Path
import resource
from statistics import median
import subprocess


def cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("engines", nargs="+", help="e.g. node ./silk-direct ./silk-llvm")
    p.add_argument("--runs", type=int, default=9)
    args = p.parse_args()
    if args.runs < 1:
        p.error("use a positive run count")
    runs = {exe: [] for exe in args.engines}
    expected = None
    for i in range(args.runs):
        offset = i % len(args.engines)
        for exe in args.engines[offset:] + args.engines[:offset]:
            start = cpu()
            out = subprocess.check_output([exe, Path(__file__).with_name("bench.cjs")])
            ms = (cpu() - start) * 1000
            rows = [json.loads(line) for line in out.splitlines()]
            checks = [row[:2] for row in rows]
            if expected is None:
                expected = checks
            if len(rows) != 3 or checks != expected:
                raise SystemExit(f"Unexpected results from {exe}: {checks}")
            runs[exe].append([ms] + [row[2] for row in rows])
    print("engine cpu-ms gzip-MiB/s gunzip-MiB/s crc32-MiB/s")
    for exe, measurements in runs.items():
        print(exe, *(round(median(row), 2) for row in zip(*measurements)))


if __name__ == "__main__":
    main()
