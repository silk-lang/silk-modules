#!/bin/sh
set -eu
cd "$(dirname "$0")"
cli=${1:-.vel-cache/out/silkjs-native}
actual=$("$cli" builtins/sockets.cjs)
test "$actual" = 'Socket fairness, shutdown and zero-length UDP passed'
echo "$actual"
if [ "$#" -ge 2 ]; then
  script=net-reactor-smoke.cjs
  expected=$(node "$2/$script")
  actual=$("$cli" "$2/$script")
  if [ "$expected" != "$actual" ]; then
    printf 'Node %s\nVel  %s\n' "$expected" "$actual" >&2
    exit 1
  fi
  echo "$script matched Node"
  SILKJS_RUNTIME="$cli" node "$2/compat.mjs" '^(net-half-close-streams|unix-socket-empty-input-close|udp-send-view-boundary)$'
fi
