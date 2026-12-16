#!/usr/bin/env bash
# All packages, lifecycle commands and dependencies in this test are local fixtures.
set -eu
exe=$(realpath "${1:?expected path to silkjs}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME=$work SILKJS_STORE=$work/store
mkdir -p "$work/app/packages/lib" "$work/app/packages/app" "$work/native"
cd "$work/app"
cat >package.json <<'JSON'
{"name":"root","workspaces":["packages/*"],"scripts":{"postinstall":"read made < packages/app/made.txt && printf %s \"$made\" > seen.txt"}}
JSON
cat >packages/lib/package.json <<'JSON'
{"name":"lib","scripts":{"prepare":"printf lib > ../made.txt"}}
JSON
cat >packages/app/package.json <<'JSON'
{"name":"app","dependencies":{"lib":"workspace:*"},"scripts":{"preinstall":"cat ../made.txt > made.txt","prepare":"echo -$npm_lifecycle_event-$npm_package_name >> made.txt"}}
JSON
"$exe" install --offline
test "$(cat seen.txt)" = lib-prepare-app
echo '{"name":"root","scripts":{"install":"exit 3"}}' >package.json
if "$exe" install --offline 2>error; then exit 1; else test "$?" = 3; fi
grep -F "failed install in" error
"$exe" ci --offline --ignore-scripts
echo ignore-scripts=true >.npmrc
"$exe" ci --offline
: >.npmrc
cat >../native/package.json <<'JSON'
{"name":"native","version":"1.0.0","scripts":{"preinstall":"echo pre >> events","install":"echo $npm_lifecycle_event >> events","postinstall":"echo post >> events","prepare":"exit 7"}}
JSON
echo '{"name":"root","dependencies":{"native":"file:../native"}}' >package.json
"$exe" install --offline 2>blocked
grep -F 'native@1.0.0+' blocked
test ! -e node_modules/native/events
echo '{"name":"root","dependencies":{"native":"file:../native"},"allowBuilds":{"native":true}}' >package.json
"$exe" ci --offline | grep -F '1 linked'
test -f node_modules/.sjs/native@*/.built
test "$(cat node_modules/native/events)" = "$(printf 'pre\ninstall\npost')"
"$exe" ci --offline | grep -F '0 linked'
test "$(wc -l <node_modules/native/events)" = 3
test ! -e ../native/events
"$exe" ci --offline --ignore-scripts
test ! -e node_modules/native/events

# A package with only binding.gyp needs explicit permission too. Stub the
# builder in the project so this exercises the package runner without Python
# headers, an external toolchain or any network access.
echo '{"name":"native","version":"1.2.3"}' >../native/package.json
echo '{}' >../native/binding.gyp
mkdir "$work/tools"
cat >"$work/tools/node-gyp" <<'SH'
#!/bin/sh
set -eu
test "$npm_package_name@$npm_package_version" = native@1.2.3
test "$npm_lifecycle_event" = install
test -f binding.gyp
test "$PWD/package.json" -ef "$npm_package_json"
test "$INIT_CWD" -ef "$HOME/app"
case $PATH in
  "$PWD/node_modules/.bin:"*"$HOME/app/node_modules/.bin:"*"$HOME/tools:"*"/sjs-bin-"*) ;;
  *) exit 94 ;;
esac
echo "$@" >>built
SH
chmod +x "$work/tools/node-gyp"
export PATH="$work/tools:$PATH"
echo '{"name":"root","dependencies":{"native":"file:../native"}}' >package.json
"$exe" install --offline 2>blocked
grep -F 'native@1.2.3+' blocked
test ! -e node_modules/native/built
echo '{"name":"root","dependencies":{"native":"file:../native"},"allowBuilds":{"native":true}}' >package.json
"$exe" ci --offline
test "$(cat node_modules/native/built)" = rebuild
"$exe" ci --offline
test "$(cat node_modules/native/built)" = rebuild
test ! -e ../native/built
cat >../native/package.json <<'JSON'
{"name":"native","version":"1.2.3","scripts":{"install":"echo 'it broke' >&2; exit 9","postinstall":"touch later"}}
JSON
if "$exe" install --offline 2>error; then exit 1; else test "$?" = 9; fi
grep -F 'it broke' error
grep -F 'failed install in' error | grep -F 'native@1.2.3'
test ! -e node_modules/native/later
