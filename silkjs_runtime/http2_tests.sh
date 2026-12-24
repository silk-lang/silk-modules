#!/bin/sh
# Run in the native CLI. The TLS cases create ephemeral certificates using OpenSSL.
set -eu
cd "$(dirname "$0")"
cli=${1:-.silk-cache/out/silkjs-native}
result=$("$cli" builtins/http2.cjs)
test "$result" = 'HTTP/2 compatibility request and trailers passed'
echo "$result"
if [ "$#" -ge 2 ]; then
  for mode in controls cancel settings-limit goaway exchange tls unknown-protocol; do
    result=$("$cli" "$2/http2-controls-smoke.cjs" "$mode")
    test "$result" = "HTTP2 $mode: OK"
    echo "$result"
  done
  for mode in contracts headers memory rejected resets invalid padding settings deflate header-block reserved concurrency extensions; do
    result=$("$cli" "$2/http2-resource-controls-smoke.cjs" "$mode")
    test "$result" = "HTTP2 resource controls passed: $mode"
    echo "$result"
  done
  SILKJS_RUNTIME="$cli" node "$2/compat.mjs" '^http2-large-body-trailers-node-peer$'
fi
