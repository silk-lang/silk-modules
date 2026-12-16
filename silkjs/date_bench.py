"""Compare Date.now against the former runtime wrapper in the same CLI."""
import argparse
from pathlib import Path
import resource
from statistics import median
import subprocess
import tempfile


SCRIPT = """
const native = globalThis.__silkHost;
const clock = process.argv[2] === 'wrapper' ? { now: () => native('date') } : Date;
let valid = 0;
for (let i = 0; i < 50000; i++) {
  if (clock.now() > 0) valid++;
}
console.log(valid);
"""


def cpu():
    used = resource.getrusage(resource.RUSAGE_CHILDREN)
    return used.ru_utime + used.ru_stime


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtimes", type=Path, nargs="+")
    parser.add_argument("--rounds", type=int, default=11)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")
    with tempfile.TemporaryDirectory() as tmp:
        driver = Path(tmp) / "clock.cjs"
        driver.write_text(SCRIPT)
        for runtime in args.runtimes:
            samples = {"wrapper": [], "intrinsic": []}
            for i in range(args.rounds):
                for mode in list(samples)[::1 if i % 2 == 0 else -1]:
                    start = cpu()
                    output = subprocess.check_output([runtime.resolve(), driver, mode], timeout=60)
                    samples[mode].append(1000 * (cpu() - start))
                    if output.strip() != b"50000":
                        raise SystemExit(f"{runtime} {mode} clock checksum mismatch")
            for mode, times in samples.items():
                print(runtime, mode, f"{median(times):.2f}", "median CPU ms", flush=True)


if __name__ == "__main__":
    main()
