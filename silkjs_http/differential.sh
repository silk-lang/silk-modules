#!/bin/sh
# The upstream comparison accepts two identical throwing parsers. Also
# require a complete, nonthrowing ledger and successful process exits.
set -eu
src=$(cd "${1:-../modules}" && pwd)
tests=$src/silkjs/modules/runtime/tests
cd "$(dirname "$0")/../silkjs_runtime"
silk=${SILK:-silk}
for target in silkjs-native silkjs-silk-http; do
  "$silk" build --target "$target" --backend="${2:-direct}" "${3:--O3}" --cfg allocChecks
  log=.silk-cache/out/$target.http.log
  ".silk-cache/out/$target" "$tests/http-parser-cases.cjs" >"$log"
  node - "$log" <<'JS'
const assert = require('node:assert/strict');
const results = require('node:fs').readFileSync(process.argv[2], 'utf8').trim().split('\n').map(JSON.parse);
assert.equal(results.length, 73);
assert.equal(new Set(results.map(r => r.name)).size, results.length);
for (const {name,events} of results) {
  assert.ok(events.length && events.every(e => e[0] !== 'threw'), name);
}
assert.deepEqual(results.find(r => r.name === 'get').events, [
  ['begin'], ['complete', 1, 1, ['Host', 'x', 'User-Agent', 'test'], 'GET', '/a?b=c', null, null, false, true],
  ['message'], ['executed', 50]
]);
JS
done
node "$tests/http-parser-differential.mjs" .silk-cache/out/silkjs-silk-http .silk-cache/out/silkjs-native
