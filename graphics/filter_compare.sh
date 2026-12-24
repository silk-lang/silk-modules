#!/bin/sh
# Compare the Silk filter primitives with the original Silk's vector.filter, byte for byte,
# and time both filter benches.
#   sh graphics/filter_compare.sh MODULES_CHECKOUT [CPU] [RUNS]
# MODULES_CHECKOUT is a silk-lang/modules checkout (f87d615 or later). silk must be
# on PATH, and the original Silk at ~/.silk-original/bin/silk or $ORIGINAL_SILK. The script copies the vector package into a temporary
# directory, adds filter_cases_original.silk as a second program next to the original Silk's
# filter-bench, builds every program with both backends, and checks that
#  1. the nine bench outputs of each Silk build equal the original Silk's LLVM outputs, and
#  2. the 157 outputs of filter_cases.silk equal those of filter_cases_original.silk.
# Then it prints median milliseconds per frame over RUNS interleaved launches
# pinned to CPU.
set -eu
original=${ORIGINAL_SILK:-$HOME/.silk-original/bin/silk}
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
cp "$here/graphics/filter_cases_original.silk" "$work/vector/filter-diff/src/main.silk"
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
    (cd "$work/vector/$program" && "$original" build --ignore-silk-version --release --backend "$backend" -q)
    exe=$(find "$work/vector/$program/build" -type f -perm -u+x -name "graphics-vector-$program*" | head -1)
    cp "$exe" "$work/original-$program-$backend"
  done
  silk --root "$here" --backend="$backend" -O3 -o "$work/silk-bench-$backend" graphics/filter_bench.silk
  silk --root "$here" --backend="$backend" -O3 -o "$work/silk-cases-$backend" graphics/filter_cases.silk
done

mkdir -p "$work/original" "$work/out"
(cd "$work/original" && "$work/original-filter-bench-llvm" > /dev/null 2>&1)
(cd "$work/original" && "$work/original-filter-diff-llvm" > /dev/null 2>&1)
status=0
for backend in llvm direct; do
  mkdir -p "$work/out/$backend"
  "$work/silk-bench-$backend" "$work/original/vector-source.rgba" "$work/out/$backend" 1 2> /dev/null
  for name in blur4 blur16 saturate dilate3 gamma sharpen turbulence lighting displace; do
    if ! cmp -s "$work/original/vector-$name.rgba" "$work/out/$backend/silk-$name.rgba"; then
      echo "bench $name differs from the original Silk on $backend"
      status=1
    fi
  done
  "$work/silk-cases-$backend" "$work/original/vector-source.rgba" "$work/out/cases-$backend.bin"
  if ! cmp -s "$work/original/silk-cases.bin" "$work/out/cases-$backend.bin"; then
    echo "filter cases differ from the original Silk on $backend"
    status=1
  fi
done
[ "$status" = 0 ] && echo "All bench outputs and 157 filter cases equal the original Silk's bytes on both backends"

python3 - "$work" "$cpu" "$runs" <<'PY'
import collections, statistics, subprocess, sys
work, cpu, runs = sys.argv[1], sys.argv[2], int(sys.argv[3])
programs = {
    'Original LLVM': ([f'{work}/original-filter-bench-llvm'], f'{work}/original'),
    'Silk LLVM': ([f'{work}/silk-bench-llvm', f'{work}/original/vector-source.rgba', f'{work}/out/llvm'], work),
    'Original direct': ([f'{work}/original-filter-bench-direct'], f'{work}/original'),
    'Silk direct': ([f'{work}/silk-bench-direct', f'{work}/original/vector-source.rgba', f'{work}/out/direct'], work),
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
