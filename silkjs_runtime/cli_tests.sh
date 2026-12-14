#!/usr/bin/env bash
# Run from this package with VEL set to the absolute path of the compiler.
set -euo pipefail
compiler=${VEL:-vel}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/node_modules/fixture/lib"
printf '%s\n' '{"main":"lib/index.js"}' > "$work/node_modules/fixture/package.json"
printf '%s\n' 'module.exports = { answer: 42 }' > "$work/node_modules/fixture/lib/index.js"
printf '%s\n' '{"message":"loaded"}' > "$work/data.json"
cat > "$work/lib.cjs" <<'JS'
exports.answer = require('fixture').answer
exports.message = require('./data.json').message
JS
cat > "$work/app.cjs" <<'JS'
#!/usr/bin/env silkjs
const lib = require('./lib')
const assert = require('node:assert')
assert.strictEqual(require('./lib.cjs'), lib)
console.log(lib.answer, lib.message, process.argv.slice(2).join(','))
JS
cat > "$work/part.mjs" <<'JS'
export const answer = 42
JS
cat > "$work/main.mjs" <<'JS'
import { basename } from 'node:path'
import { answer } from './part.mjs'
import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
const mod = await import('./part.mjs')
const data = await readFile(process.argv[2], 'utf8')
console.log(basename(process.argv[1]), await wait(1, answer + mod.answer), data.trim())
JS
cat > "$work/append.mjs" <<'JS'
import { appendFileSync, readFileSync } from 'node:fs'
import { appendFile } from 'node:fs/promises'
const file = process.argv[2]
appendFileSync(file, '61', 'hex')
appendFileSync(file, Buffer.from('bc'))
await appendFile(file, 'def')
console.log(readFileSync(file, 'utf8'))
JS
bad="$work/bad.js"
printf '%s\n' 'let ; = {' > "$bad"
for backend in direct llvm; do
  for level in 0 3; do
    "$compiler" build --target silkjs --backend="$backend" -O"$level"
    exe="$PWD/.vel-cache/out/silkjs"
    expect() {
      local expected=$1
      shift
      local actual
      actual=$("$exe" "$@")
      if [[ "$actual" != "$expected" ]]; then
        printf 'Expected [%s], got [%s]\n' "$expected" "$actual" >&2
        exit 1
      fi
    }
    if [[ "${SILKJS_PCRE2:-0}" == 1 ]]; then
      node semantics.cjs > "$work/expected"
      "$exe" semantics.cjs > "$work/actual"
      diff -u "$work/expected" "$work/actual"
    fi
    expect 42 -p 'const x = 6; x * 7'
    expect 42 - <<< 'console.log(6 * 7)'
    expect 'a/b' -e "console.log(require('node:path').join('a', 'b'))"
    expect '42 loaded a,b' "$work/app.cjs" a b
    expect 'main.mjs 84 {"message":"loaded"}' "$work/main.mjs" "$work/data.json"
    expect 'abcdef' "$work/append.mjs" "$work/out-$backend-$level.txt"
    expect '' --check "$work/main.mjs"
    if "$exe" --check "$bad" > "$work/out" 2> "$work/err"; then exit 1; fi
    test -s "$work/err"
    status=0
    "$exe" -e 'process.exit(7);throw 4' || status=$?
    test "$status" -eq 7
    "$exe" -e "console.log('one');console.error('oops');console.info('i');console.warn('w','x')" > "$work/out" 2> "$work/err"
    diff -u <(printf 'one\ni\n') "$work/out"
    diff -u <(printf 'oops\nw x\n') "$work/err"
    if [[ "$level" == 3 && -n "${SILKJS_TESTS:-}" ]]; then
      count=0
      while IFS= read -r name; do
        script="$SILKJS_TESTS/silkjs/$name"
        node -e "globalThis.print=console.log;require('node:vm').runInThisContext(require('node:fs').readFileSync(process.argv[1],'utf8'))" "$script" > "$work/expected"
        "$exe" "$script" > "$work/actual"
        cmp "$work/expected" "$work/actual" || { echo "Mismatch on $name" >&2; exit 1; }
        count=$((count+1))
      done < ../silkjs/runtime-fixtures.txt
      echo "$count CLI scripts matched Node on $backend"
    fi
    echo "CLI $backend -O$level passed"
  done
done
