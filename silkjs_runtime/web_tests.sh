#!/bin/sh
# Web APIs using the same native entry point as the upstream Node peer.
set -eu
cd "$(dirname "$0")"
exe=${1:-.silk-cache/out/silkjs-native}
tests=${2-../../modules/silkjs/modules/runtime/tests}
test "$("$exe" -p 'typeof EventSource')" = undefined
test "$("$exe" --experimental-eventsource --no-experimental-eventsource -p 'typeof EventSource')" = undefined
"$exe" --experimental-eventsource builtins/web-events.mjs
if [ -n "$tests" ]; then
  "$exe" "$tests/filereader-smoke.cjs"
  "$exe" "$tests/heap-image-smoke.cjs"
  result=$("$exe" --expose-gc "$tests/util-abort-transfer-smoke.cjs" --cleanup)
  printf '%s\n' "$result" | grep -Fx 'Abort transfer, reasons, rollback, workers and weak-resource ownership passed'
  "${NODE:-node}" "$tests/eventsource-smoke.cjs" "$exe"
fi
