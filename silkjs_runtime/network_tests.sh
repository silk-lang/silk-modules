#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.silk-cache/out/silkjs-native}
actual=$("$cli" builtins/sockets.cjs)
test "$actual" = 'Socket fairness, shutdown and zero-length UDP passed'
echo "$actual"
actual=$("$cli" builtins/dns.cjs)
test "$actual" = 'DNS system lookup, resolver isolation and packet validation passed'
echo "$actual"
actual=$("$cli" builtins/emitter.cjs)
test "$actual" = 'Emitter identity and one-shot removal passed'
echo "$actual"
actual=$("$cli" --expose-gc builtins/dynamic-import.cjs)
test "$actual" = 'Dynamic import, cyclic live bindings and late CommonJS factories passed'
echo "$actual"
if [ "$#" -ge 2 ]; then
  actual=$("$cli" "$2/ws-native-smoke.cjs")
  test "$actual" = 'ws native smoke passed'
  echo "$actual"
  actual=$("$cli" builtins/http.cjs)
  test "$actual" = 'HTTP chunking, trailers and header validation passed'
  echo "$actual"
  actual=$("$cli" "$2/dns-resolver-smoke.cjs")
  test "$actual" = 'dns resolver smoke ok'
  echo "$actual"
  actual=$("$cli" builtins/serve.mjs)
  test "$actual" = 'Serve validation, binding and shutdown passed'
  echo "$actual"
  actual=$("$cli" "$2/serve-smoke.cjs")
  test "$actual" = 'serve smoke ok'
  echo "$actual"
  actual=$("$cli" "$2/crypto-certificates-smoke.cjs")
  test "$actual" = 'crypto certificates smoke passed'
  echo "$actual"
  actual=$("$cli" "$2/tls-contracts-smoke.cjs")
  for scenario in context revoked signatures versions dh tickets info renegotiate renegotiate-server disable abuse tls13 trace shutdown; do
    printf '%s\n' "$actual" | grep -Fx "TLS contract passed: $scenario"
  done
  node "$2/web-boundaries-smoke.cjs" "$cli"
  script=net-reactor-smoke.cjs
  expected=$(node "$2/$script")
  actual=$("$cli" "$2/$script")
  if [ "$expected" != "$actual" ]; then
    printf 'Node %s\nSilk  %s\n' "$expected" "$actual" >&2
    exit 1
  fi
  echo "$script matched Node"
  SILKJS_RUNTIME="$cli" node "$2/compat.mjs" '^(net-half-close-streams|unix-socket-empty-input-close|udp-send-view-boundary|http-pipeline-response-order|http-reject-ambiguous-framing|http-agent-keepalive-default)$'
fi
