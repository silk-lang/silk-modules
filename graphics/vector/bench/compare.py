"""Run the vector package against the six checked the original Silk output digests."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import statistics
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SCENES = ("fills", "strokes", "gradients", "polygon", "icons", "images")


def run(executable, target, allowed=()):
    target.mkdir(parents=True, exist_ok=True)
    job = subprocess.run([executable], cwd=target, capture_output=True, text=True, check=True)
    stats = {}
    for line in (job.stdout + job.stderr).splitlines():
        bits = line.split()
        if len(bits) == 2 and bits[0] in SCENES:
            stats[bits[0]] = float(bits[1])
    if set(stats) != set(SCENES):
        raise SystemExit(f"Missing measurements from {executable} {job.stderr}")
    for record in (HERE / "silk.sha256").read_text().splitlines():
        digest, filename = record.split()
        data = (target / filename).read_bytes()
        if len(data) != 512 * 512 * 4 or hashlib.sha256(data).hexdigest() != digest:
            scene = filename.removeprefix("vector-").removesuffix(".rgba")
            if scene not in allowed:
                raise SystemExit(f"Failed byte comparison for {target / filename}")
            print(f"{scene} differs from the original Silk digest (allowed)")
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", choices=("direct", "llvm"), default="llvm")
    parser.add_argument("--original", type=Path, help="Prebuilt upstream graphics-vector-bench executable")
    parser.add_argument("--runs", type=int, default=1)
    parser.add_argument("--no-build", action="store_true")
    parser.add_argument("--api", action="store_true",
                        help="Run api_bench, the same scenes through the graphics package")
    parser.add_argument("--allow-differ", action="append", default=[], choices=SCENES,
                        help="Report this scene's digest instead of failing on it")
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("Choose at least one run")
    work = ROOT / "build" / "vector"
    package = HERE.parent / "api_bench" if args.api else HERE
    product = "graphics_vector_api_bench" if args.api else "graphics_vector_bench"
    target = work / (args.backend + ("-api" if args.api else ""))
    target.mkdir(parents=True, exist_ok=True)
    binary = target / "bench"
    if not args.no_build:
        subprocess.run([os.environ.get("SILK", "silk"), "build", "--backend=" + args.backend, "-O3"],
                       cwd=package, check=True)
        shutil.copy2(package / ".silk-cache/out" / product, binary)
    executables = {"Silk": (binary, target)}
    if args.original:
        executables["Original"] = (args.original.resolve(), work / "original")
    measurements = {name: [] for name in executables}
    for i in range(args.runs):
        order = list(executables)
        for name in reversed(order) if i % 2 else order:
            measurements[name].append(run(*executables[name], args.allow_differ))
    if args.allow_differ:
        print("The other RGBA images matched the original Silk checksums on every run")
    else:
        print("All six RGBA images matched the original Silk checksums on every run")
    print("Median milliseconds per frame, 20 frames per scene")
    for scene in SCENES:
        timing = {k: statistics.median(v[scene] for v in group)
                  for k, group in measurements.items()}
        result = f"{scene:10}  Silk {timing['Silk']:9.4f}"
        if args.original:
            result += f"  the original Silk {timing['Original']:9.4f}  Silk/original {timing['Silk']/timing['Original']:.3f}"
        print(result)


if __name__ == "__main__":
    main()
