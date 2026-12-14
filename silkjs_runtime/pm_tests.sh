#!/usr/bin/env bash
# Offline version of the registry and workspace cases from package-manager-smoke.cjs.
# Run from this package after vel build. Only source written here is executed.
set -euo pipefail
exe=${1:-"$PWD/.vel-cache/out/silkjs"}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME=$work/home SILKJS_STORE=$work/store
mkdir -p "$HOME" "$SILKJS_STORE" "$work/project" "$work/repo/packages/"{lib,app}
echo 'offline=true' > "$HOME/.npmrc"
python3 - <<'PY'
import os, io, json, hashlib, tarfile, pathlib
store = pathlib.Path(os.environ['SILKJS_STORE'])
def fixture(name, version, deps, source):
    buf = io.BytesIO()
    manifest = dict(name=name, version=version, dependencies=deps, main='index.js')
    with tarfile.open(fileobj=buf, mode='w:gz') as archive:
        for path, data in [('package.json', json.dumps(manifest)), ('index.js', source)]:
            entry = tarfile.TarInfo('package/' + path)
            entry.size = len(data.encode())
            archive.addfile(entry, io.BytesIO(data.encode()))
    digest = hashlib.sha1(buf.getvalue()).hexdigest()
    (store / ('tgz-' + digest)).write_bytes(buf.getvalue())
    manifest['dist'] = dict(tarball='https://fixture.invalid/' + name + '.tgz', shasum=digest)
    doc = {'name': name, 'dist-tags': {'latest': version}, 'versions': {version: manifest}}
    key = hashlib.sha256(('https://registry.npmjs.org/' + name).encode()).hexdigest()
    (store / ('doc-' + key)).write_text('\n' + json.dumps(doc))
fixture('greeter', '1.0.0', {'worder': '^2.0.0'}, 'module.exports = () => "hello " + require("worder");')
fixture('worder', '2.1.0', {}, 'module.exports = "world";')
PY
cd "$work/project"
printf '{\n  "name": "app",\n  "private": true\n}\n' > package.json
cp package.json original
echo 'console.log(require("greeter")());' > main.js
if "$exe" ci 2> error; then exit 1; fi
grep -q 'the lockfile does not match package.json' error
"$exe" add greeter > added
grep -Fq '+ greeter ^1.0.0' added
grep -Fq '2 packages: 0 downloaded, 2 linked' added
printf '{\n  "name": "app",\n  "private": true,\n  "dependencies": {\n    "greeter": "^1.0.0"\n  }\n}\n' | diff -u - package.json
test -L node_modules/greeter
test ! -e node_modules/worder
test "$("$exe" main.js)" = 'hello world'
cp sjs.lock saved
mv node_modules old
mv "$SILKJS_STORE"/doc-* "$work/"
"$exe" ci
cmp saved sjs.lock
test "$("$exe" main.js)" = 'hello world'
# Do not replace a working install when cached content fails verification.
archives=("$SILKJS_STORE"/tgz-*)
mv "${archives[0]}" saved.tgz
echo invalid > "${archives[0]}"
if "$exe" ci 2> error; then exit 1; fi
grep -q 'digest mismatch' error
cmp saved sjs.lock
test "$("$exe" main.js)" = 'hello world'
mv saved.tgz "${archives[0]}"
cp package.json required
cp original package.json
if "$exe" install --frozen-lockfile 2> error; then exit 1; fi
grep -q 'the lockfile does not match package.json' error
mv required package.json
mv "$work"/doc-* "$SILKJS_STORE/"
"$exe" update greeter
"$exe" remove greeter
cmp original package.json
test ! -e node_modules/greeter
if "$exe" add nothing-by-this-name 2> error; then exit 1; fi
grep -q '^silkjs: .*offline' error
cmp original package.json
echo 'registry=http://fixture.invalid/' > .npmrc
if "$exe" add greeter 2> error; then exit 1; fi
grep -q 'registry configuration' error
cmp original package.json
echo 'offline=true' > .npmrc
"$exe" add -DE greeter 2> error && exit 1 || grep -q 'unknown package option' error
"$exe" add -D -E greeter
grep -q '"devDependencies": {' package.json
grep -q '"greeter": "1.0.0"' package.json
"$exe" add -O greeter@^1.0.0
if grep -q devDependencies package.json; then exit 1; fi
grep -q '"optionalDependencies": {' package.json
"$exe" remove greeter
cmp original package.json
echo '{"name":"app","scripts":{"hello":"echo hi from $npm_lifecycle_event","prestop":"echo first","stop":"exit 4"}}' > package.json
test "$("$exe" run hello -- 'two words' --flag)" = 'hi from hello two words --flag'
"$exe" run stop > stopped && exit 1 || test "$?" -eq 4
grep -qx first stopped
"$exe" run | grep -Fx 'hello: echo hi from $npm_lifecycle_event'
test "$("$exe" exec sh -c 'echo "$npm_package_name in $PWD"')" = "app in $PWD"

echo 'console.log("ran as", require("node:path").basename(process.argv0));' > install
test "$(PATH=/nowhere "$exe" exec /bin/sh -c 'node install')" = 'ran as node'

cd "$work/repo"
mkdir -p packages/ignored
echo '{"name":"app"}' > packages/ignored/package.json
echo '{"name":"repo","private":true,"workspaces":["packages/*","!packages/ignored"]}' > package.json
echo '{"name":"@repo/lib","scripts":{"build":"echo library"},"version":"1.0.0","main":"index.js","dependencies":{"worder":"^2.0.0"}}' > packages/lib/package.json
echo 'module.exports = () => "lib says " + require("worder");' > packages/lib/index.js
echo '{"name":"app","scripts":{"build":"echo app"},"dependencies":{"@repo/lib":"workspace:*"}}' > packages/app/package.json
echo 'console.log(require("@repo/lib")(), require("greeter")());' > packages/app/main.js
"$exe" install --filter app | grep -Fx '0 packages: 0 downloaded, 0 linked'
test -L packages/app/node_modules/@repo/lib
test ! -e packages/lib/node_modules
"$exe" install --filter app...
test -L packages/lib/node_modules/worder
cd packages/app
"$exe" install
test -f ../../sjs.lock
test ! -f sjs.lock
test -L node_modules/@repo/lib
test -d ../../node_modules/.sjs/worder@2.1.0
cd ../lib
"$exe" add --filter app greeter
cd ../app
"$exe" ci
test "$("$exe" main.js)" = 'lib says world hello world'
"$exe" ci --filter @repo/lib
test "$("$exe" main.js)" = 'lib says world hello world'
"$exe" ci --filter app
"$exe" ci -F app -F @repo/lib
test "$("$exe" main.js)" = 'lib says world hello world'
"$exe" run -r build > order
diff -u <(printf 'in %s/packages/lib\nlibrary\nin %s/packages/app\napp\n' "$work/repo" "$work/repo") order
echo 'offline package commands passed'
