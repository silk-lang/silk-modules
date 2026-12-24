"""Measure child CPU time for matching Blob workloads on POSIX."""
import argparse
import json
from pathlib import Path
import resource
from statistics import median
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent


def cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def previous_adapter(revision):
    source = subprocess.check_output(
        ["git", "show", f"{revision}:silkjs_zlib/bootstrap.silk"], cwd=HERE, text=True)
    lo = source.index('  "function byteStream(bytes)')
    hi = source.index('  "if (!globalThis.Response)', lo)
    body = ''.join(json.loads(line.strip()) for line in source[lo:hi].splitlines())
    return body.replace("if (!globalThis.Blob)", "if (true)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engines", nargs="+", help="For example node ./direct ./llvm")
    parser.add_argument("--rounds", type=int, default=9)
    parser.add_argument("--baseline", help="Git revision containing the previous zlib Blob adapter")
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")
    driver = HERE / "bench.mjs"
    print("Median CPU milliseconds per 128 iterations, including startup")
    with tempfile.TemporaryDirectory() as tmp:
        scripts = [driver]
        if args.baseline:
            legacy = Path(tmp) / "baseline.mjs"
            legacy.write_text(previous_adapter(args.baseline) + "\n" + driver.read_text())
            scripts.insert(0, legacy)
        for engine in args.engines:
            print(engine, *(file.stem for file in scripts), sep="\t")
            for case in ("compose", "slice", "read", "stream"):
                expected = None
                times = {file: [] for file in scripts}
                for i in range(args.rounds):
                    for script in scripts[::1 if i % 2 == 0 else -1]:
                        t = cpu()
                        result = subprocess.check_output([engine, script, case])
                        times[script].append(1000 * (cpu() - t))
                        if expected is None:
                            expected = result
                        if not result or result != expected:
                            raise SystemExit(f"Checksum mismatch in {case} for {engine}")
                print(case, *(f"{median(times[f]):.2f}" for f in scripts), sep="\t", flush=True)


if __name__ == "__main__":
    main()
