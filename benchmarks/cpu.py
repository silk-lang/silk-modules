"""Measure the existing benchmarks with CPU time on Linux, using isolated sources."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

from compare import CASES

ROOT = Path(__file__).resolve().parents[1]


def compile_programs(root, compiler):
    shutil.copy2(ROOT / "benchmarks/cpu.silk", root / "benchmarks/cpu.silk")
    for name in CASES:
        entry = root / name / "bench.silk"
        original = entry.read_text()
        timer = "import std.time { Instant }"
        if original.count(timer) != 1:
            raise ValueError(f"Unexpected timer import in {entry}")
        entry.write_text(original.replace(timer, "import benchmarks.cpu { Instant }"))
        directory = root / "build" / name
        directory.mkdir(parents=True, exist_ok=True)
        for backend in ("direct", "llvm"):
            target = directory / f"bench-O3-{backend}"
            subprocess.run([compiler, "--root", ".", "-O3", "--backend=" + backend,
                            "-o", target, entry], cwd=root, check=True, stdout=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", default="87ca37a")
    parser.add_argument("--pairs", default=21, type=int)
    parser.add_argument("--silk", default=os.getenv("SILK", "silk"))
    args = parser.parse_args()
    if not sys.platform.startswith("linux"):
        parser.error("This clock requires Linux")
    compiler = shutil.which(args.silk)
    if not compiler:
        parser.error("Specify a Silk executable with --silk")
    compiler = str(Path(compiler).resolve())
    with tempfile.TemporaryDirectory() as tmp:
        before = Path(tmp) / "before"
        after = Path(tmp) / "after"
        before.mkdir()
        after.mkdir()
        archive = Path(tmp) / "before.tar"
        subprocess.run(["git", "archive", "--format=tar", "-o", archive, args.baseline],
                       cwd=ROOT, check=True)
        subprocess.run(["tar", "xf", archive, "-C", before], check=True)
        files = subprocess.check_output(["git", "ls-files", "-z", "--cached", "--others",
                                         "--exclude-standard"], cwd=ROOT)
        subprocess.run(["tar", "--null", "-T", "-", "-cf", Path(tmp) / "after.tar"],
                       input=files, cwd=ROOT, check=True)
        subprocess.run(["tar", "xf", Path(tmp) / "after.tar", "-C", after], check=True)
        for folder in (before, after):
            compile_programs(folder, compiler)
        subprocess.run([sys.executable, ROOT / "benchmarks/compare.py", before, after,
                        "--pairs", str(args.pairs)], check=True)


if __name__ == "__main__":
    main()
