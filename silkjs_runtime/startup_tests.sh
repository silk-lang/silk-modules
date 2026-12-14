#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.vel-cache/out/silkjs-native}
actual=$("$cli" builtins/startup.cjs)
test "$actual" = 'Fork JSON IPC framing and disconnect passed'
echo "$actual"
if [ "$#" -ge 2 ]; then
  actual=$("$cli" "$2/startup-controls-smoke.cjs")
  test "$actual" = 'Startup warnings, rejection policy, allowed environment flags and worker/fork inheritance smoke passed'
  echo "$actual"
  actual=$("$cli" "$2/repl-domain-smoke.cjs")
  test "$actual" = 'REPL domain ownership, async errors, isolation, and recovery: PASS'
  echo "$actual"
fi
