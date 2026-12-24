#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.silk-cache/out/silkjs-native}
actual=$("$cli" builtins/process.cjs)
test "$actual" = 'File watch delivered a change through the event loop'
echo "$actual"
test "$("$cli" builtins/watch-file.cjs)" = 'watchFile passed'
test "$("$cli" builtins/listen-and-await.mjs)" = 'listen and await passed'
test "$("$cli" builtins/os-api.mjs)" = 'os api passed'
test "$("$cli" builtins/process-os.cjs)" = "$(cat builtins/process-os.expected)"
test "$("$cli" builtins/fs-streams.cjs)" = "$(cat builtins/fs-streams.expected)"
test "$("$cli" builtins/gc-bounded.cjs)" = "collections keep memory bounded and parsers alive"
test "$("$cli" builtins/emitter-api.cjs 2>/dev/null)" = "$(cat builtins/emitter-api.expected)"
test "$("$cli" builtins/output-order.cjs 2>&1)" = "$(printf 'a\nb\nc\nd')"
test "$("$cli" builtins/codecs.cjs)" = "$(cat builtins/codecs.expected)"
test "$("$cli" builtins/tick-order.cjs)" = "tick nested promise microtask promise-tick"
test "$("$cli" builtins/stdio.cjs kinds </dev/null 2>/dev/null | cat)" = "Socket SyncWriteStream ReadStream 1 2 0  false false false false function function"
test "$(printf 'a\nb\nc' | "$cli" builtins/stdio.cjs lines)" = "a|b|c"
test "$(printf 'xy' | "$cli" builtins/stdio.cjs sync)" = "XY"
test "$("$cli" builtins/stdio.cjs sync < builtins/tick-order.cjs | head -c 12)" = "'USE STRICT'"
test "$("$cli" builtins/stdio.cjs order | cat)" = "$(printf 'ab\ncde')"
test "$("$cli" builtins/stdio.cjs intercept)" = '["hidden 1\n"]'
fatal=$("$cli" builtins/fatal-report.cjs 2>&1) && exit 1
case "$fatal" in *"Promise.reject(new Error('must fail'));"*"Error: must fail"*"Node.js v"*) ;; *) echo "$fatal"; exit 1;; esac
if [ "$#" -ge 2 ]; then
  actual=$("$cli" "$2/process-diagnostics-smoke.cjs")
  test "$actual" = 'Process diagnostics smoke passed'
  echo "$actual"
  actual=$("$cli" "$2/process-report-options-smoke.cjs")
  test "$actual" = 'Report configuration ownership, inheritance, startup precedence and output smoke passed'
  echo "$actual"
  actual=$("$cli" "$2/process-report-workers-smoke.cjs")
  test "$actual" = 'Live busy/idle worker snapshots, native-block timeout and exit race passed'
  echo "$actual"
  if [ "$#" -ge 4 ]; then
    ulimit -c 0
    actual=$(SILKJS_NAPI_PROVIDER="$3" "$cli" "$2/process-report-fatal-smoke.cjs" "$4")
    test "$actual" = 'Actual native fatal failure writes enabled report and respects disabled setting'
    echo "$actual"
  fi
fi
