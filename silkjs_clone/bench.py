"""Compare clone paths by median child CPU time including startup, on POSIX."""
import argparse
from pathlib import Path
import resource
from statistics import median
import subprocess


def cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engines", nargs="+", help="For example node ./direct ./llvm")
    parser.add_argument("--rounds", type=int, default=9)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")
    driver = Path(__file__).resolve().with_name("bench.cjs")
    for engine in args.engines:
        results = {name: [] for name in ("general", "graph", "copy", "move")}
        for i in range(args.rounds):
            for name in list(results)[::1 if i % 2 == 0 else -1]:
                start = cpu()
                output = subprocess.check_output([engine, driver, name], timeout=60)
                results[name].append(1000 * (cpu() - start))
                expected = 17000 if name in ("general", "graph") else 896
                if int(output) != expected:
                    raise SystemExit(f"Checksum mismatch for {engine} {name}")
        print(engine, *results, sep="\t")
        print("CPU ms", *(f"{median(values):.2f}" for values in results.values()), sep="\t")


if __name__ == "__main__":
    main()
