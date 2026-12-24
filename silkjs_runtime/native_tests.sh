#!/bin/sh
# Compare the supported Node builtins with an independent JS runtime.
set -eu
cd "$(dirname "$0")"
silk=${SILK:-silk}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/crypto.mjs" <<'JS'
import {createHash, createHmac, hash, pbkdf2Sync, scryptSync, hkdfSync, randomBytes, timingSafeEqual} from 'node:crypto'
const part=Buffer.from('00616200','hex').subarray(1,3)
const ctx=createHash('sha256').update(part)
const copy=ctx.copy()
console.log(ctx.update('c').digest('hex'),copy.digest('base64'))
console.log(hash('sha256', 'abc'), hash('shake128', 'abc', {outputLength:12}))
console.log(createHmac('sha256',Buffer.from('key')).update('616263','hex').digest('hex'))
console.log(pbkdf2Sync('key','salt',10,16,'sha256').toString('hex'))
console.log(scryptSync('key','salt',16,{N:16,r:1,p:1,maxmem:1048576}).toString('hex'))
console.log(Buffer.from(hkdfSync('sha256','key','salt','info',16)).toString('hex'))
console.log(timingSafeEqual(part,Buffer.from('ab')),timingSafeEqual(part,Buffer.from('ac')))
try { timingSafeEqual(part,Buffer.alloc(1)) } catch(e) { console.log(e.code) }
try { ctx.digest() } catch(e) { console.log(e.code) }
randomBytes(8,(err,buf)=>console.log(err===null,Buffer.isBuffer(buf),buf.length))
JS
cat > "$work/combined.cjs" <<'JS'
const {createHash}=require('crypto')
const {DatabaseSync}=require('node:sqlite')
const db=new DatabaseSync(':memory:')
const body=createHash('sha256')
const parser=__http(0,(k,x)=>{if(k===7)console.log(x[7]);if(k===8)body.update(Buffer.from(x))})
const session=__http2('create',[0])
console.log(__crypto(),__http(11),__http2(),WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0])))
__http(3,parser,Buffer.from('POST /api HTTP/1.1\r\nHost: localhost\r\nContent-Length: 3\r\n\r\na'))
setImmediate(()=>{
  __http(3,parser,Buffer.from('bc'))
  __http(1,parser)
  __http2('settings',[session,new Uint8Array(0)])
  console.log(__http2('send',[session]).length,db.prepare('SELECT 42 AS n').get().n,body.digest('hex'))
  __http2('release',[session])
  db.close()
})
JS
node "$work/crypto.mjs" > "$work/expected"
node builtins/v8-serialization.cjs > "$work/wire"
node ../silkjs_tls/context.mjs > "$work/tls.expected"
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -x509 \
  -days 1 -subj /CN=localhost -addext subjectAltName=DNS:localhost \
  -keyout "$work/key.pem" -out "$work/cert.pem" 2>"$work/openssl.log"
cat > "$work/combined" <<'EXPECTED'
3.5.4 9.4.3 1.66.0 true
/api
24 42 ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
EXPECTED
for backend in direct llvm; do
  for level in 0 3; do
    "$silk" build --target silkjs-native --backend="$backend" -O"$level" --cfg allocChecks
    exe=.silk-cache/out/silkjs-native
    "$exe" "$work/crypto.mjs" > "$work/result"
    diff -u "$work/expected" "$work/result"
    "$exe" ../silkjs_openssl/interop.cjs
    "$exe" builtins/v8-serialization.cjs > "$work/wire.result"
    diff -u "$work/wire" "$work/wire.result"
    "$exe" ../silkjs_tls/context.mjs > "$work/tls.result"
    diff -u "$work/tls.expected" "$work/tls.result"
    "$exe" ../silkjs_tls/pair.cjs "$work/cert.pem" "$work/key.pem"
    "$exe" "$work/combined.cjs" > "$work/result"
    diff -u "$work/combined" "$work/result"
    "$exe" --experimental-webstorage storage_tests.cjs
    "$exe" ../silkjs_wasi/checks.cjs
    actual=$("$exe" builtins/cluster.cjs)
    test "$actual" = 'TCP connections alternate between cluster workers'
    if [ -n "${SILKJS_RUNTIME_TESTS:-}" ]; then
      actual=$("$exe" "$SILKJS_RUNTIME_TESTS/cli-watch-run-smoke.cjs")
      test "$actual" = 'CLI watch restart/dependency/signal and package runner smoke passed'
      for policy in rr none; do
        for transport in udp tls; do
          actual=$(CLUSTER_TLS_KEY="$work/key.pem" CLUSTER_TLS_CERT="$work/cert.pem" \
            "$exe" "$SILKJS_RUNTIME_TESTS/cluster-transport-smoke.cjs" "$transport" "$policy")
          case "$actual" in
            "cluster UDP $policy:"*" OK"|"cluster TLS $policy:"*" OK") echo "$actual" ;;
            *) echo "$actual" >&2; exit 1 ;;
          esac
        done
      done
      "$exe" "$SILKJS_RUNTIME_TESTS/webstorage-smoke.cjs"
      "$exe" "$SILKJS_RUNTIME_TESTS/webstorage-reentrancy-smoke.cjs"
      "$exe" "$SILKJS_RUNTIME_TESTS/v8-public-smoke.cjs"
      for suite in public provider pqc-encoding webcrypto-modern key-clone; do
        OPENSSL="${OPENSSL:-$(command -v openssl)}" NODE_REFERENCE="${NODE_REFERENCE:-$(command -v node)}" \
          "$exe" "$SILKJS_RUNTIME_TESTS/crypto-$suite-smoke.cjs"
      done
      sh network_tests.sh "$exe" "$SILKJS_RUNTIME_TESTS"
      sh http2_tests.sh "$exe" "$SILKJS_RUNTIME_TESTS"
      python3 ../silkjs_wamr/tests.py "$exe" "$SILKJS_RUNTIME_TESTS"
      python3 ../silkjs_wasi/tests.py "$exe" "$SILKJS_RUNTIME_TESTS"
      python3 ../silkjs_inspector/tests.py "$exe" --upstream "$SILKJS_RUNTIME_TESTS"
    else
      sh network_tests.sh "$exe"
      sh http2_tests.sh "$exe"
      python3 ../silkjs_inspector/tests.py "$exe"
    fi
    sh test_runner_tests.sh "$exe" "${SILKJS_RUNTIME_TESTS:-}"
    sh web_tests.sh "$exe" "${SILKJS_RUNTIME_TESTS:-}"
    sh typescript_tests.sh "$exe"
    python3 ../silkjs_amaro/tests.py "$exe"
    echo "Native runtime passed $backend -O$level"
  done
done
