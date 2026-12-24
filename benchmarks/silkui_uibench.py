"""Run the Silk UI ui-bench workloads in the original Silk and in the Silk port, one after the other per
workload on the same CPU, and write one CSV row per workload.

Build the two programs first:
  (cd ../modules/silk-ui && silk build --release --manifest-path modules/bench/silk.toml)
  (cd silkui/bench && silk build --target ui-bench --backend=llvm -O3)
Then, from the silk-modules root:
  taskset -c 3 python3 benchmarks/silkui_uibench.py --modules ../modules > benchmarks/silkui-uibench.csv
"""
import argparse, csv, re, subprocess, sys
from pathlib import Path

UNITS = {"ns": 1, "us": 1e3, "ms": 1e6, "s": 1e9}
ORIGINAL = re.compile(r"^(\S+)\s+([\d.]+) (ns|us|ms|s)\s+([\d.]+) (ns|us|ms|s)\s+(\d+)", re.M)
SILK = re.compile(r"^(\S.*?) median_ns (\d+) least_ns (\d+) operations (\d+)", re.M)


def names(root):
    text = (root / "silkui/bench/names.silk").read_text()
    return re.findall(r'"([a-z_]+::[^"]+)"', text)


def original(program, name):
    out = subprocess.run([program, name], capture_output=True, text=True).stdout
    for m in ORIGINAL.finditer(out):
        if m[1] == name:
            return float(m[2]) * UNITS[m[3]], float(m[4]) * UNITS[m[5]]
    return None


def silk(program, cwd, name):
    out = subprocess.run([program, name], capture_output=True, text=True, cwd=cwd).stdout
    for m in SILK.finditer(out):
        if m[1] == name:
            return float(m[2]), float(m[3])
    return None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--modules", default="../modules", help="silk-lang/modules checkout")
    p.add_argument("--filter", default="")
    a = p.parse_args()
    root = Path(__file__).resolve().parent.parent
    original_bin = Path(a.modules).resolve() / "build/x86_64-unknown-linux-gnu/release/ui-bench"
    bench = root / "silkui/bench"
    silk_bin = bench / ".silk-cache/out/ui-bench"
    w = csv.writer(sys.stdout)
    w.writerow(["workload", "original_median_ns", "original_least_ns", "silk_llvm_median_ns", "silk_llvm_least_ns", "silk_over_original"])
    for name in names(root):
        if a.filter not in name:
            continue
        s, v = original(str(original_bin), name), silk(str(silk_bin), bench, name)
        ratio = f"{v[0] / s[0]:.3g}" if s and v and s[0] > 0 else ""
        cells = lambda pair: [f"{x:.0f}" for x in pair] if pair else ["", ""]
        w.writerow([name, *cells(s), *cells(v), ratio])
        sys.stdout.flush()


if __name__ == "__main__":
    main()
