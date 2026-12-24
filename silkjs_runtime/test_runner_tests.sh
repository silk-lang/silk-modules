#!/bin/sh
set -eu
cd "$(dirname "$0")"
exe=${1:-.silk-cache/out/silkjs-native}
tests=${2-../../modules/silkjs/modules/runtime/tests}
check_reporter() {
  output=$("$exe" --test --test-reporter="$1" builtins/test-context.mjs)
  printf '%s\n' "$output" | grep -qF "$2"
}
check_reporter dot '.-'
check_reporter junit 'name="await &amp; report"'
check_reporter tap 'ok 2 - skipped # SKIP'
check_reporter spec 'passed 1'
if [ -z "$tests" ]; then exit 0; fi
for suite in plan snapshots execution-coverage; do
  "${NODE:-node}" "$tests/test-$suite-smoke.cjs" "$exe"
done
log=$("$exe" --experimental-test-module-mocks "$tests/test-mocking-smoke.cjs")
printf '%s\n' "$log"
# Check the final asynchronous test actually ran before the event loop drained.
printf '%s\n' "$log" | grep -q '^ok 4 - module mocks'
