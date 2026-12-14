#!/bin/sh
# Offline checks for the native CLI. Call with the path to silkjs-native.
set -eu
exe=$1
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/value.cts" <<'TS'
module.exports = { number: 21 as number }
TS
cat > "$work/part.mts" <<'TS'
import input from './value.cts'
export function twice(n: number): number { return input.number * n }
TS
cat > "$work/main.ts" <<'TS'
#!/usr/bin/env silkjs
import { twice } from './part.mts'
import { stripTypeScriptTypes, createRequire } from 'node:module'
const x: number = twice(2)
console.log(x, process.features.typescript, process.versions.amaro, typeof createRequire)
console.log(stripTypeScriptTypes('const n: number = 42;'))
TS
cat > "$work/helper.cts" <<'TS'
const value = require('./value.cts')
console.log((value.number as number) * 2)
TS
cat > "$work/enum.ts" <<'TS'
enum Answer { Yes = 42 }
console.log(Answer.Yes)
TS
cat > "$work/check.mts" <<'TS'
import absent from './absent.mts'
const x: number = absent
throw new Error('must never execute')
TS
mkdir -p "$work/node_modules/unsupported"
echo 'module.exports = 42 as number' > "$work/node_modules/unsupported/index.ts"
echo "console.log(require('unsupported/index.ts'))" > "$work/dep.js"
expect() {
  expected=$1
  shift
  output=$("$exe" "$@")
  if [ "$output" != "$expected" ]; then
    echo "Expected [$expected], got [$output] for $*" >&2
    exit 1
  fi
}
reject() {
  if "$exe" "$@" > "$work/out" 2> "$work/err"; then
    echo "Unexpected success for $*" >&2
    exit 1
  fi
  test -s "$work/err"
}
expect '42 strip 1.1.11 function
const n         = 42;' "$work/main.ts"
expect 42 "$work/helper.cts"
expect 42 --experimental-transform-types "$work/enum.ts"
expect 42 --experimental-transform-types --no-enable-source-maps "$work/enum.ts"
expect '' --check "$work/check.mts"
expect '' --check --experimental-transform-types "$work/enum.ts"
reject "$work/enum.ts"
grep -q ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX "$work/err"
grep -q 'enum.ts:1' "$work/err"
reject --check "$work/enum.ts"
reject "$work/dep.js"
grep -q ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING "$work/err"
expect 42 -p 'const x:number=42;x'
expect 42 --input-type=commonjs-typescript -p 'const x:number=42;x'
expect 42 --input-type module-typescript -e 'const x:number=42;console.log(x)'
expect 42 --experimental-transform-types -p 'enum Answer{Yes=42};Answer.Yes'
expect 42 --input-type=module-typescript - <<'TS'
const x:number=42
console.log(x)
TS
expect 42 - <<'TS'
const x:number=42
console.log(x)
TS
reject --input-type=module -e 'const x:number=42;console.log(x)'
reject --no-experimental-strip-types "$work/main.ts"
expect false --experimental-transform-types --no-strip-types -p 'process.features.typescript'
expect transform --no-strip-types --experimental-transform-types -p 'process.features.typescript'
expect strip --experimental-transform-types --no-experimental-transform-types -p 'process.features.typescript'
expect strip --no-strip-types --experimental-strip-types -p 'process.features.typescript'
expect 'const n         = 42;' --no-strip-types -p "require('module').stripTypeScriptTypes('const n: number = 42;')"
echo 'TypeScript CLI passed'
