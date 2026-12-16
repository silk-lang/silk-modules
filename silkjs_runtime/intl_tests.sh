#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.vel-cache/out/silkjs-native}
tests=${2:-../../modules/silkjs/modules/runtime/tests}
export TZ=UTC
temp=$(mktemp -d)
trap 'rm -f "$temp/reference" "$temp/current"; rmdir "$temp"' EXIT
"${NODE:-node}" "$tests/intl-smoke.cjs" >"$temp/reference"
unset SILKJS_NO_ICU
"$cli" "$tests/intl-smoke.cjs" >"$temp/current"
diff -u "$temp/reference" "$temp/current"
SILKJS_NO_ICU=1 "$cli" "$tests/intl-smoke.cjs" >"$temp/current"
diff -u "$temp/reference" "$temp/current"
echo "Intl reports match Node with the default and built-in providers"
