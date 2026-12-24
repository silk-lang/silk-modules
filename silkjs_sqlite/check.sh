#!/bin/sh
# Compare the unmodified SilkJS fixture against the reference Node version.
set -eu
exe=$1
tests=$2
node=${NODE_REFERENCE:-node}
here=$(dirname "$0")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
"$exe" "$here/typed.cjs" >"$work/typed"
grep -Fx 'SQLite typed bindings, callbacks, tag cache and extension gates passed' "$work/typed"
"$node" --no-warnings "$tests/sqlite-smoke.mjs" >"$work/node.json"
"$exe" "$tests/sqlite-smoke.mjs" >"$work/silk.json"
test -s "$work/node.json"
diff -u "$work/node.json" "$work/silk.json"
echo 'SQLite fixture output matches Node'
