"""Compare the release original Silk crdt-bench binary with both Silk -O3 backends."""
import argparse
import csv
from pathlib import Path
import re
from statistics import median
import subprocess
import sys

CASES = ("type", "remote", "checkout x50", "textAt x50", "spans x100", "save+load")
EXPECTED = (20001, 20001, 509667, 509667, 66300, 20001)


def sample(program):
    output = subprocess.check_output([program], text=True)
    records = re.findall(r"^(?:crdt_sync )?(.+?) (\d+) (ms|ns)\s+checksum (\d+)$",
                         output, re.MULTILINE)
    if (tuple(row[0] for row in records) != CASES or
            tuple(int(row[3]) for row in records) != EXPECTED):
        raise ValueError(f"{program} produced unexpected results: {output}")
    return [int(value) / (1_000_000 if unit == "ns" else 1)
            for _, value, unit, _ in records]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original_bench", type=Path)
    parser.add_argument("--rounds", type=int, default=21)
    args = parser.parse_args()
    if args.rounds < 3:
        parser.error("Use at least three rounds")
    programs = [args.original_bench.resolve(), Path("build/crdt_sync/bench-O3-direct"),
                Path("build/crdt_sync/bench-O3-llvm")]
    timings = [[] for _ in programs]
    for program in programs:
        sample(program)
    for n in range(args.rounds):
        for offset in range(3):
            i = (n + offset) % 3
            timings[i].append(sample(programs[i]))
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("case", "checksum", "original_ms", "direct_ms", "llvm_ms"))
    for j, name in enumerate(CASES):
        writer.writerow((name, EXPECTED[j],
                         *(round(median(run[j] for run in group), 3) for group in timings)))


if __name__ == "__main__":
    main()
