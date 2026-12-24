#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.silk-cache/out/silkjs-native}
actual=$("$cli" builtins/startup.cjs)
test "$actual" = 'Fork JSON IPC framing and disconnect passed'
echo "$actual"
"$cli" -e "require('node:assert/strict').throws(()=>require('node:stream/iter'))"
"$cli" --experimental-stream-iter --no-experimental-stream-iter -e "require('node:assert/strict').throws(()=>require('node:zlib/iter'))"
actual=$("$cli" --experimental-stream-iter --input-type=module -e "
  import { textSync, pullSync, pipeToSync } from 'node:stream/iter'
  import { compressGzipSync, decompressGzipSync } from 'node:zlib/iter'
  const value = textSync(pullSync(['ab', 'cd'], compressGzipSync(), decompressGzipSync()))
  console.log(value, pipeToSync([value], {writeSync(){ return true }}))")
test "$actual" = 'abcd 4'
if [ "$#" -ge 2 ]; then
  actual=$("$cli" "$2/startup-controls-smoke.cjs")
  test "$actual" = 'Startup warnings, rejection policy, allowed environment flags and worker/fork inheritance smoke passed'
  echo "$actual"
  actual=$("$cli" "$2/repl-domain-smoke.cjs")
  test "$actual" = 'REPL domain ownership, async errors, isolation, and recovery: PASS'
  echo "$actual"
  python3 "$2/repl-sigint-smoke.py" "$cli"
  python3 "$2/repl-preview-smoke.py" "$cli"
  "$cli" "$2/util-trace-sigint-smoke.cjs"
  actual=$("$cli" "$2/trace-uncaught-smoke.cjs")
  test "$actual" = 'ok'
  actual=$("$cli" --experimental-stream-iter "$2/iterable-streams-smoke.cjs")
  test "$actual" = 'iterable streams smoke: ok'
  echo "$actual"
fi
