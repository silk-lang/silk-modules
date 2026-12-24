#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
silk=${SILK:-silk}
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
for backend in direct llvm; do
    for level in 0 3; do
        exe=$temp/$backend-$level
        "$silk" --backend="$backend" -O"$level" --cfg allocChecks -o "$exe" benchkit/main.silk
        "$exe" 2 /bin/echo success --next /bin/sh -c 'echo success; echo compute_ns 131 >&2' >"$temp/report"
        python3 - "$temp/report" <<'PY'
import json,sys
report=json.load(open(sys.argv[1]))
assert report["rounds"]==2
a,b=report["commands"]
assert a["compute_ns"]["median"]==0 and b["compute_ns"]["median"]==131
for row in a,b:
    for name in "wall_ns","cpu_ns","max_rss_kib","minor_faults","major_faults":
        x,y=row[name]["samples"]
        assert row[name]["median"]==(x+y)//2
        if name in ("wall_ns","cpu_ns"): assert x>0 and y>0
PY
        "$exe" 1 /bin/echo a --next /bin/echo b >"$temp/out" 2>"$temp/err" && exit 1
        grep -q 'stdout mismatch' "$temp/err"
        rc=0
        "$exe" 1 /bin/sh -c 'exit 23' >"$temp/out" 2>"$temp/err" || rc=$?
        test "$rc" = 23
        "$exe" 1 /bin/sh -c '/usr/bin/head -c 100000 /dev/zero; /usr/bin/head -c 100000 /dev/zero >&2' >/dev/null
        echo "benchkit $backend -O$level passed"
    done
done
