#!/bin/sh
set -eu
cd "$(dirname "$0")"
exe=${1:-.vel-cache/out/silkjs-native}
tests=${2:-../../modules/silkjs/modules/runtime/tests}
for suite in plan snapshots execution-coverage; do
  "${NODE:-node}" "$tests/test-$suite-smoke.cjs" "$exe"
done
log=$("$exe" --experimental-test-module-mocks "$tests/test-mocking-smoke.cjs")
printf '%s\n' "$log"
# Check the final asynchronous test actually ran before the event loop drained.
printf '%s\n' "$log" | grep -q '^ok 4 - module mocks'
