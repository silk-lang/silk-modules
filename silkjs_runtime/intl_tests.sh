#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.silk-cache/out/silkjs-native}
tests=${2:-../../modules/silkjs/modules/runtime/tests}
export TZ=UTC
temp=$(mktemp -d)
trap 'rm -f "$temp/reference" "$temp/current"; rmdir "$temp"' EXIT
# The engine follows the original SilkJS Intl, not ICU: error messages differ
# and ranges join with plain spaces around the dash, so compare only the
# error class and treat U+2009 as a space.
normalize() { sed -e 's/= "\([A-Za-z]*Error\): .*"$/= "\1"/' -e 's/\xe2\x80\x89/ /g'; }
"${NODE:-node}" "$tests/intl-smoke.cjs" | normalize >"$temp/reference"
"$cli" "$tests/intl-smoke.cjs" | normalize >"$temp/current"
diff -u "$temp/reference" "$temp/current"
echo "Intl reports match Node"
