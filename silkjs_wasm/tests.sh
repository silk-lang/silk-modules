#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=${OUT:-build/silkjs-wasm}
node=${NODE:-node}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
python3 - "$tmp" "${SILKJS_MACRO:-../modules/silkjs/modules/engine/bench/macro}" <<'PY'
import json,re,sys
from pathlib import Path
src=Path('silkjs_wasi_bench/main.silk').read_text()
upstream=Path(sys.argv[2])
for name in 'fib','closures':
    script=json.loads(re.search('const '+name.upper()+': str = (.*);',src).group(1))
    if upstream.is_dir(): assert (upstream/(name+'.js')).read_text()==script
    (Path(sys.argv[1])/(name+'.js')).write_text(script)
(Path(sys.argv[1])/'chunk.js').write_text(' '*8191+'print(41+1,scriptArgs[0].split("/").pop(),scriptArgs[1])')
PY
invoke() {
    name=$1
    shift
    case "$kind" in
      native-*) "$out/$name-$kind" "$@" ;;
      *) "$node" --no-warnings silkjs_wasm/run.mjs "$out/$name-$kind.wasm" "$@" ;;
    esac
}
for kind in native-direct native-llvm direct wasi; do
    for task in fib closures; do
        case "$task" in fib) checksum=75025 ;; closures) checksum=27300000 ;; esac
        result=$(invoke silkjs-wasi-bench "$task" 2>"$tmp/time")
        test "$result" = "$task checksum $checksum"
        grep -Eq '^compute_ns [1-9][0-9]*$' "$tmp/time"
        test "$(invoke silkjs-wasm "$tmp/$task.js")" = "$checksum"
    done
    test "$(invoke silkjs-wasm "$tmp/chunk.js" extra)" = "42 chunk.js extra"
    test "$(invoke silkjs-wasm --eval 'print(6*7)')" = 42
    test "$(invoke silkjs-wasm -e 'print(performance.now()>0,scriptArgs.join(","),Math.random()>=0)' arg1 arg2)" = "true arg1,arg2 true"
    rc=0
    invoke silkjs-wasi-bench invalid 2>"$tmp/err" || rc=$?
    test "$rc" = 2
    grep -q 'unknown workload' "$tmp/err"
    invoke silkjs-wasm -e 'function {' 2>"$tmp/err" && exit 1
    test -s "$tmp/err"
    invoke silkjs-wasm "$tmp/missing.js" 2>"$tmp/err" && exit 1
    grep -q 'could not read script' "$tmp/err"
    echo "silkjs-wasm and silkjs-wasi-bench $kind passed"
done
