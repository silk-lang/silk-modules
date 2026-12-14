#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.vel-cache/out/silkjs-native}
"$cli" worker_tests.cjs
"$cli" worker_lock_tests.cjs
"$cli" builtins/diagnostics.cjs
if [ "$#" -ge 2 ]; then
  for name in worker-entry worker-options worker-messaging worker-locks worker-resource-controls fs-public; do
    "$cli" "$2/$name-smoke.cjs"
  done
  for name in worker-heap-limit worker-profiles; do
    "$cli" --max-steps 2000000000 "$2/$name-smoke.cjs"
  done
fi
