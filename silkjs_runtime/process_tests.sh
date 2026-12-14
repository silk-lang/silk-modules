#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.vel-cache/out/silkjs-native}
actual=$("$cli" builtins/process.cjs)
test "$actual" = 'File watch delivered a change through the event loop'
echo "$actual"
if [ "$#" -ge 2 ]; then
  actual=$("$cli" "$2/process-diagnostics-smoke.cjs")
  test "$actual" = 'Process diagnostics smoke passed'
  echo "$actual"
  actual=$("$cli" "$2/process-report-options-smoke.cjs")
  test "$actual" = 'Report configuration ownership, inheritance, startup precedence and output smoke passed'
  echo "$actual"
fi
