"""Compare property access and descriptor costs on two builds of the SilkJS CLI."""
import argparse
from pathlib import Path
import resource
from statistics import median
import subprocess
import tempfile


CASES = {
    "sameKeyDifferentLayouts": (b"300000", """
function read(a, b) {
  let total = 0;
  for (let i = 0; i < 100000; i++) total += a.x + b.x;
  return total;
}
console.log(read({x: 1, y: 5}, {y: 7, x: 2}));
"""),
    "defineProperty": (b"79999", """
const obj = {x: 0}, d = {value: 0, writable: true, configurable: true};
for (let i = 0; i < 80000; i++) {
  d.value = i;
  Object.defineProperty(obj, 'x', d);
}
console.log(obj.x);
"""),
    "getOwnPropertyDescriptor": (b"30000", """
const obj = {x: 1, y: 2, z: 3};
let total = 0;
for (let i = 0; i < 30000; i++) total += Object.getOwnPropertyDescriptor(obj, 'x').value;
console.log(total);
"""),
    "hasOwnProperty": (b"160000", """
const obj = {x: 1, y: 2, z: 3};
let total = 0;
for (let i = 0; i < 160000; i++) if (obj.hasOwnProperty('x')) total++;
console.log(total);
"""),
}


def cpu():
    used = resource.getrusage(resource.RUSAGE_CHILDREN)
    return used.ru_utime + used.ru_stime


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--rounds", type=int, default=11)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")
    with tempfile.TemporaryDirectory() as tmp:
        for name, (checksum, source) in CASES.items():
            driver = Path(tmp) / f"{name}.cjs"
            driver.write_text(source)
            times = {args.baseline: [], args.candidate: []}
            for i in range(args.rounds):
                for cli in list(times)[::1 if i % 2 == 0 else -1]:
                    start = cpu()
                    output = subprocess.check_output([cli.resolve(), "--max-steps=100000000", driver], timeout=60)
                    times[cli].append(1000 * (cpu() - start))
                    if output.strip() != checksum:
                        raise SystemExit(f"{cli} {name} checksum mismatch")
            for cli, samples in times.items():
                print(cli, name, f"{median(samples):.2f}", "median CPU ms", flush=True)


if __name__ == "__main__":
    main()
