#!/usr/bin/env bash
# Offline integration coverage. Supply the absolute path to the SilkJS executable.
set -eu
exe=$(realpath "${1:?expected path to silkjs}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME=$work SILKJS_STORE=$work/store
mkdir -p "$work/app" "$work/lib/src" "$work/lib/node_modules/x" "$work/lib/.git" "$work/tool"
cd "$work/app"
printf '%s\n' '{"name":"lib","version":"2.0.0"}' >../lib/package.json
printf 'one\n' >../lib/src/index.js
ln -s index.js ../lib/src/ignored
touch ../lib/node_modules/x/index.js ../lib/.git/index
printf '%s\n' '{"name":"tool","bin":"./run.js"}' >../tool/package.json
printf '#!/bin/sh\n' >../tool/run.js
printf '%s\n' '{"dependencies":{"lib":"file:./../lib","@my/tool":"link:../tool"}}' >package.json
"$exe" install --offline
test "$(cat node_modules/lib/src/index.js)" = one
test ! -e node_modules/lib/node_modules
test ! -e node_modules/lib/.git
test ! -L node_modules/lib/src/ignored
test node_modules/@my/tool/run.js -ef ../tool/run.js
test node_modules/.bin/tool -ef ../tool/run.js
python3 - <<'PY'
from pathlib import Path
import base64, hashlib, json
lock = json.loads(Path("sjs.lock").read_text())
key, = lock["packages"]
assert key.startswith("lib@2.0.0+")
pkg = lock["packages"][key]
assert pkg["resolved"] == "file:../lib"
body = b"".join(name.encode()+b"\0-"+hashlib.sha256((Path("../lib")/name).read_bytes()).digest()
                for name in ["package.json", "src/index.js"])
assert pkg["integrity"] == "sha512-"+base64.b64encode(hashlib.sha512(body).digest()).decode()
assert lock["importers"]["."]["links"]["@my/tool"] == "link:../tool"
PY
ln node_modules/lib/src/index.js ../installed
"$exe" ci --offline | grep -F '0 linked'
test node_modules/lib/src/index.js -ef ../installed
mv node_modules ../original
"$exe" ci --offline
test node_modules/@my/tool -ef ../tool
printf 'two\n' >../lib/src/index.js
if "$exe" ci --offline; then exit 1; fi
test "$(cat node_modules/lib/src/index.js)" = one
"$exe" install --offline
test "$(cat node_modules/lib/src/index.js)" = two
test "$(cat ../lib/src/index.js)" = two
"$exe" remove @my/tool --offline
test ! -L node_modules/@my/tool
test -f ../tool/run.js
mkdir -p packages/one packages/two
printf '%s\n' '{"name":"root","workspaces":["packages/*"]}' >package.json
printf '%s\n' '{"name":"one","dependencies":{"dep":"file:../../../lib","other":"link:../two"}}' >packages/one/package.json
printf '%s\n' '{"name":"two","dependencies":{"dep":"link:../../../tool"}}' >packages/two/package.json
"$exe" install --offline
"$exe" ci --offline
test packages/one/node_modules/other -ef packages/two
test packages/two/node_modules/dep -ef ../tool
test "$(cat packages/one/node_modules/dep/src/index.js)" = two
