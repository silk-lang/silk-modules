#!/bin/sh
# Run from the repository root or this directory. Accept an external CLI
# path for comparing release builds.
set -eu
cd "$(dirname "$0")"
cli=${UI_BENCH_CLI:-.silk-cache/out/ui-bench}
log=$(mktemp)
trap 'rm -f "$log"' EXIT
"$cli" --smoke >"$log"
expected=$(grep -c '^  "' names.silk)
test "$(wc -l <"$log")" -eq "$expected"
awk '$2 != "median_ns" && $3 != "median_ns" && $4 != "median_ns" {exit 1}
     $(NF-1) != "operations" || $NF != 1 {exit 1}' "$log"
echo "$expected workloads passed"
name='declarative::ViewBenchmark.move_one_row'
"$cli" --iterations 4 "$name" | grep -F "$name operations 4 compute_ns "
"$cli" --quick '::NestedDepth.leaf_resized' | grep -F 'median_ns'
if "$cli" --iterations 0 "$name" 2>/dev/null; then exit 1; else test "$?" -eq 2; fi
if "$cli" --iterations 1 'move_one_row'; then exit 1; else test "$?" -eq 1; fi
if "$cli" --smoke no-such-benchmark; then exit 1; else test "$?" -eq 1; fi
