#!/bin/sh
# The upstream Node harness launches the supplied executable with real files.
set -eu
cd "$(dirname "$0")"
cli=${1:-.silk-cache/out/silkjs-native}
tests=${2:-../../modules/silkjs/modules/runtime/tests}
"$cli" --check builtins/common-return.cjs
test "$("$cli" builtins/common-return.cjs)" = 'return from entry'
if "$cli" --input-type=module --check builtins/common-return.cjs 2>/dev/null; then exit 1; fi
if "$cli" -e 'return 1' 2>/dev/null; then exit 1; fi
"$cli" builtins/dynamic-import.cjs
"$cli" "$tests/startup-modules-smoke.cjs"
node "$tests/module-resolution-controls-smoke.cjs" "$cli"
node "$tests/preloads-smoke.cjs" "$cli"
node "$tests/module-hooks-smoke.cjs" "$cli"
"$cli" "$tests/loader-private-builtins-smoke.cjs"
"$cli" "$tests/source-maps-smoke.cjs"
node "$tests/module-compile-cache-smoke.cjs" "$cli"
for name in postgres-query postgres-rows; do
  expected=$(node "$tests/$name-smoke.cjs")
  actual=$("$cli" "$tests/$name-smoke.cjs")
  if [ "$actual" != "$expected" ]; then
    printf '%s\n' "$name output differs from Node" "$actual" >&2
    exit 1
  fi
  printf '%s\n' "$name smoke passed"
done
"$cli" "$tests/idle-cpu-smoke.cjs"
