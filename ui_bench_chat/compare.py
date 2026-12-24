"""Compare release ui-bench-chat executables with identical inputs on Linux."""
import argparse
import os
from pathlib import Path
import re
import resource
import statistics
import subprocess


def cpu():
    r = resource.getrusage(resource.RUSAGE_CHILDREN)
    return (r.ru_utime + r.ru_stime) * 1000


def sample(binary, runs):
    start = cpu()
    output = subprocess.check_output(
        [binary, "--fonts", "fonts", "--runs", str(runs), "--no-timing"], text=True
    )
    elapsed = (cpu() - start) / runs
    assert "checksum 0x69a01e8ce1e1779f" in output, output
    timings = re.findall(r"style\+layout_ms ([0-9.]+)", output)
    return elapsed, float(timings[-1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("direct", type=Path)
    parser.add_argument("llvm", type=Path)
    parser.add_argument("--runs", type=int, default=2)
    parser.add_argument("--rounds", type=int, default=9)
    args = parser.parse_args()
    programs = [p.resolve() for p in (args.original, args.direct, args.llvm)]
    os.chdir(Path(__file__).parent)
    results = [[] for _ in programs]
    for turn in range(args.rounds):
        for i in range(3):
            n = (turn + i) % 3
            results[n].append(sample(programs[n], args.runs))
    print(f"Median of {args.rounds} rotated rounds, {args.runs} layouts per process")
    for name, values in zip(("Original", "Direct", "LLVM"), results):
        elapsed, layout = map(statistics.median, zip(*values))
        print(f"{name:7}  {elapsed:.2f} ms CPU including setup, {layout:.2f} ms style+layout wall time")


if __name__ == "__main__":
    main()
