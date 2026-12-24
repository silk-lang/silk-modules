#!/bin/sh
# Compare the hash, MAC and derivation section of the trusted pinned Node fixture.
set -eu
src=$(cd "${1:-../modules}" && pwd)
cd "$(dirname "$0")/../silkjs_runtime"
silk=${SILK:-silk}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
node - "$src/silkjs/modules/runtime/tests/crypto-cases.cjs" "$work" <<'JS'
const fs = require('node:fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
const end = source.indexOf('const key = n => Buffer.alloc(n, 0x42)');
if (end < 0) throw new Error('Review the updated upstream crypto cases');
fs.writeFileSync(process.argv[3] + '/cases.cjs', source.slice(0, end) +
  'for (const record of out) console.log(JSON.stringify(record));\n');
JS
node "$work/cases.cjs" > "$work/expected"
test "$(wc -l < "$work/expected")" -eq 227
target="${4:-silkjs-silk}"
"$silk" build --target "$target" --backend="${2:-direct}" "${3:--O3}" --cfg allocChecks
".silk-cache/out/$target" "$work/cases.cjs" > "$work/result"
diff -u "$work/expected" "$work/result"
echo "$target matched all 227 crypto records"
