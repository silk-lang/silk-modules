#!/bin/sh
# Compare the Vel filter primitives with Silk's vector.filter, byte for byte,
# and time both filter benches.
#   sh graphics/filter_compare.sh MODULES_CHECKOUT [CPU] [RUNS]
# MODULES_CHECKOUT is a silk-lang/modules checkout (f87d615 or later). silk and
# vel must be on PATH. The script copies the vector package into a temporary
# directory, adds filter_cases.silk as a second program next to Silk's
# filter-bench, builds every program with both backends, and checks that
#  1. the nine bench outputs of each Vel build equal Silk's LLVM outputs, and
#  2. the 157 outputs of filter_cases.vel equal those of filter_cases.silk.
# Then it prints median milliseconds per frame over RUNS interleaved launches
# pinned to CPU.
set -eu
modules=$(cd "$1" && pwd)
cpu=${2:-1}
runs=${3:-7}
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

cp -r "$modules/lib/graphics/modules/vector" "$work/vector"
cp "$modules/silk.toml" "$work/silk-version.toml"
version=$(sed -n 's/^silk-version = "\(.*\)"/\1/p' "$work/silk-version.toml")
mkdir -p "$work/vector/filter-diff/src"
cp "$here/graphics/filter_cases.silk" "$work/vector/filter-diff/src/main.silk"
cat > "$work/vector/filter-diff/silk.toml" <<EOF
[package]
name = "graphics-vector-filter-diff"
version = "0.1.0"
silk-version = "$version"

[dependencies]
vector = { path = "..", package = "graphics-vector" }
EOF

for backend in llvm direct; do
  for program in filter-bench filter-diff; do
    (cd "$work/vector/$program" && silk build --ignore-silk-version --release --backend "$backend" -q)
    exe=$(find "$work/vector/$program/build" -type f -perm -u+x -name "graphics-vector-$program*" | head -1)
    cp "$exe" "$work/silk-$program-$backend"
  done
  vel --root "$here" --backend="$backend" -O3 -o "$work/vel-bench-$backend" graphics/filter_bench.vel
  vel --root "$here" --backend="$backend" -O3 -o "$work/vel-cases-$backend" graphics/filter_cases.vel
done

mkdir -p "$work/silk" "$work/out"
(cd "$work/silk" && "$work/silk-filter-bench-llvm" > /dev/null 2>&1)
(cd "$work/silk" && "$work/silk-filter-diff-llvm" > /dev/null 2>&1)
status=0
for backend in llvm direct; do
  mkdir -p "$work/out/$backend"
  "$work/vel-bench-$backend" "$work/silk/vector-source.rgba" "$work/out/$backend" 1 2> /dev/null
  for name in blur4 blur16 saturate dilate3 gamma sharpen turbulence lighting displace; do
    if ! cmp -s "$work/silk/vector-$name.rgba" "$work/out/$backend/vel-$name.rgba"; then
      echo "bench $name differs from Silk on $backend"
      status=1
    fi
  done
  "$work/vel-cases-$backend" "$work/silk/vector-source.rgba" "$work/out/cases-$backend.bin"
  if ! cmp -s "$work/silk/silk-cases.bin" "$work/out/cases-$backend.bin"; then
    echo "filter cases differ from Silk on $backend"
    status=1
  fi
done
[ "$status" = 0 ] && echo "All bench outputs and 157 filter cases equal Silk's bytes on both backends"

python3 - "$work" "$cpu" "$runs" <<'PY'
import collections, statistics, subprocess, sys
work, cpu, runs = sys.argv[1], sys.argv[2], int(sys.argv[3])
programs = {
    'Silk LLVM': ([f'{work}/silk-filter-bench-llvm'], f'{work}/silk'),
    'Vel LLVM': ([f'{work}/vel-bench-llvm', f'{work}/silk/vector-source.rgba', f'{work}/out/llvm'], work),
    'Silk direct': ([f'{work}/silk-filter-bench-direct'], f'{work}/silk'),
    'Vel direct': ([f'{work}/vel-bench-direct', f'{work}/silk/vector-source.rgba', f'{work}/out/direct'], work),
}
times = collections.defaultdict(lambda: collections.defaultdict(list))
for _ in range(runs):
    for label, (argv, cwd) in programs.items():
        done = subprocess.run(['taskset', '-c', cpu] + argv, cwd=cwd, capture_output=True, text=True)
        for line in (done.stdout + done.stderr).splitlines():
            parts = line.split()
            if len(parts) == 2:
                try:
                    times[label][parts[0]].append(float(parts[1]))
                except ValueError:
                    pass
names = 'blur4 blur16 saturate dilate3 gamma sharpen turbulence lighting displace'.split()
print('| Workload | ' + ' | '.join(programs) + ' |')
print('|---|' + '---:|' * len(programs))
for name in names:
    print(f'| {name} | ' + ' | '.join('%.3f' % statistics.median(times[label][name]) for label in programs) + ' |')
PY
exit "$status"
