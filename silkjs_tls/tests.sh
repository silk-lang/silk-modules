#!/bin/sh
set -eu
cd "$(dirname "$0")"
silk=${SILK:-silk}
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
openssl req -new -newkey rsa:2048 -nodes -x509 -days 1 -subj /CN=localhost \
    -addext subjectAltName=DNS:localhost,IP:127.0.0.1 -keyout "$work/key.pem" -out "$work/cert.pem" 2>"$work/openssl.log"
for backend in direct llvm; do
  for level in 0 3; do
    "$silk" run --backend="$backend" -O"$level" --cfg allocChecks -- "$work/cert.pem" "$work/key.pem"
  done
done
