#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=${OUT:-build/silkjs-wasm}
node=$(command -v "${NODE:-node}")
silk=${SILK:-silk}
kit=$out/benchkit
"$silk" --backend=direct -O3 -o "$kit" benchkit/main.silk
for workload in fib closures; do
    base=$out/silkjs-wasi-bench
    "$kit" "${ROUNDS:-5}" "$base-native-direct" "$workload" \
      --next "$base-native-llvm" "$workload" \
      --next "$node" --no-warnings silkjs_wasm/run.mjs "$base-direct.wasm" "$workload" \
      --next "$node" --no-warnings silkjs_wasm/run.mjs "$base-wasi.wasm" "$workload" >"$out/$workload.json"
    python3 - "$out/$workload.json" "$workload" <<'PY'
import json,sys
report=json.load(open(sys.argv[1]))
print(sys.argv[2], "median over",report["rounds"],"runs")
for label,row in zip(("native direct","native LLVM","wasm direct","WASI LLVM"),report["commands"],strict=True):
    assert min(row["compute_ns"]["samples"])>0
    print(f'{label:14} CPU {row["cpu_ns"]["median"]/1e6:7.1f} ms  wall {row["wall_ns"]["median"]/1e6:7.1f} ms  compute {row["compute_ns"]["median"]/1e6:7.1f} ms  RSS {row["max_rss_kib"]["median"]} KiB')
PY
done
