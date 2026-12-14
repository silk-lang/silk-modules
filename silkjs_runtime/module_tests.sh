#!/bin/sh
# The upstream Node harness launches the supplied executable with real files.
set -eu
cd "$(dirname "$0")"
cli=${1:-.vel-cache/out/silkjs-native}
tests=${2:-../../modules/silkjs/modules/runtime/tests}
"$cli" builtins/dynamic-import.cjs
"$cli" "$tests/startup-modules-smoke.cjs"
node "$tests/module-resolution-controls-smoke.cjs" "$cli"
node "$tests/preloads-smoke.cjs" "$cli"
node "$tests/module-hooks-smoke.cjs" "$cli"
"$cli" "$tests/loader-private-builtins-smoke.cjs"
