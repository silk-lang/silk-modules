"""Compare process CPU time for matching URL workloads across SilkJS builds."""
import argparse
from pathlib import Path
import resource
from statistics import median
import subprocess
import tempfile


CASES = ("same", "changing", "mixed", "absolute", "search", "form")
DRIVER = """
for (const mode of ['MODE']) {
  let sum = 0;
  for (let i = 0; i < 8000; ++i) {
    if (mode === 'form') {
      const p = new URLSearchParams('a=1&a=2&b=3');
      sum += p.getAll('a').length + p.size;
      continue;
    }
    const key = mode === 'changing' ? String(i) : mode === 'mixed' ? String(i % 8) : '';
    const url = mode === 'absolute' ? new URL('https://example.com/items/' + i + '?a=1&a=3#end')
      : new URL('../items' + key + '?a=1&a=3#end', 'https://example.com:443/store/index');
    sum += url.hostname.length + url.pathname.length;
    if (mode === 'search') sum += url.searchParams.get('a').length;
  }
  console.log(mode, sum);
}
"""


def cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, nargs="+")
    parser.add_argument("--rounds", type=int, default=7)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")
    engines = [path.resolve() for path in args.runtime]
    print("Median CPU milliseconds per 8,000 iterations")
    print("case", *engines, sep="\t")
    with tempfile.TemporaryDirectory() as tmp:
        for case in CASES:
            script = Path(tmp) / (case + ".cjs")
            script.write_text(DRIVER.replace("MODE", case))
            times = {engine: [] for engine in engines}
            expected = None
            for i in range(args.rounds):
                offset = i % len(engines)
                for engine in engines[offset:] + engines[:offset]:
                    t = cpu()
                    result = subprocess.check_output([engine, script])
                    times[engine].append((cpu() - t) * 1000)
                    if expected is None:
                        expected = result
                    if not result or expected != result:
                        raise SystemExit(f"Checksum mismatch in {case} for {engine}")
            print(case, *(f"{median(times[e]):.2f}" for e in engines), sep="\t", flush=True)


if __name__ == "__main__":
    main()
