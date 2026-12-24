#!/usr/bin/env bash
# Compare native byte views, codecs, JSON and binary file operations with Node.
# Optionally supply SILKJS_RUNTIME_TESTS pointing at the pinned runtime/tests.
set -euo pipefail
cd "$(dirname "$0")"
compiler=${SILK:-silk}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/bytes.mjs" <<'JS'
import buffer, { Buffer, isAscii, isUtf8 } from 'node:buffer'
import fs from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs, promisify, types } from 'node:util'
import { isTypedArray } from 'node:util/types'
import assert from 'node:assert/strict'
const file = process.argv[2]
const parsed = parseArgs({
 args:['-vvnfirst','--name=second','--no-color','--','-file'],
 options:{verbose:{type:'boolean',short:'v',multiple:true},name:{type:'string',short:'n',multiple:true},color:{type:'boolean',default:true},fallback:{type:'string',default:'default'}},
 allowNegative:true, allowPositionals:true, tokens:true
})
console.log(JSON.stringify(parsed.values),JSON.stringify(parsed.positionals),JSON.stringify(parsed.tokens.map(t=>[t.kind,t.index,t.name,t.value,t.inlineValue])))
assert.throws(()=>parseArgs({args:['--bad']}),e=>e.code==='ERR_PARSE_ARGS_UNKNOWN_OPTION')
const decoder = new TextDecoder()
console.log(decoder.decode(Uint8Array.of(0xe2,0x82),{stream:true}),decoder.decode(Uint8Array.of(0xac)))
const partial = new Uint8Array(4)
console.log(JSON.stringify(new TextEncoder().encodeInto('a😀',partial)),JSON.stringify(partial))
console.log(isTypedArray(partial), types.isArrayBuffer(partial.buffer))
console.log(await promisify((x,done)=>done(null,x*2))(21))
const data = Buffer.alloc(20)
data.fill(0x7f)
data.writeUInt16LE(0x0102)
data.writeInt32BE(-65536, 2)
data.writeFloatBE(-1.25, 6)
data.writeDoubleLE(0.125, 10)
const view = data.subarray(2, 18)
console.log(data.toString('hex'), data.readUInt16LE(), view.readInt32BE(), view.readFloatBE(4), view.readDoubleLE(8))
const d = new DataView(view.buffer,view.byteOffset,view.byteLength)
d.setUint32(0,0xdeadbeef,true)
console.log(d.getUint32(0,true),d.getFloat32(4),view.toString('base64url'))
console.log(buffer.Buffer===Buffer,Buffer.isBuffer(view),view instanceof Uint8Array,ArrayBuffer.isView(d),Array.isArray(view))
console.log(JSON.stringify(new Uint8ClampedArray([-1,255,1.5,2.5,300])))
const text = Buffer.from('hello! hello!')
text.copy(text,2,0,6)
console.log(text.indexOf('hello'),text.lastIndexOf('lo'),text.includes('ll'),text.toString(),isAscii(text),isUtf8(data))
console.log(Buffer.concat([Buffer.from('YWI=', 'base64'), Buffer.from('ff00','hex')]).toString('hex'))
console.log(JSON.stringify(Buffer.from('é😀')),new TextDecoder().decode(new TextEncoder().encode('τέλος')))
console.log(JSON.stringify(JSON.parse('{"a":[1,2],"b":null}',(k,v)=>k==='b'?undefined:v),null,2))
fs.writeFileSync(file,view)
console.log(Buffer.isBuffer(fs.readFileSync(file)), fs.readFileSync(file,'hex'),fs.statSync(file).size)
const binary = await readFile(file)
console.log(binary.equals(view),binary.byteLength,fs.readdirSync(path.dirname(file),{withFileTypes:true}).some(x=>x.isFile()&&x.name===path.basename(file)))
fs.writeFileSync(file,'cafe','hex')
console.log(fs.readFileSync(file,{encoding:'base64'}),path.relative(path.dirname(file),file))
JS
compare() {
  node "$1" "$work/data" > "$work/node"
  .silk-cache/out/silkjs "$1" "$work/data" > "$work/silk"
  cmp "$work/node" "$work/silk"
}
for backend in direct llvm; do
  for level in 0 3; do
    "$compiler" build --target silkjs --backend="$backend" -O"$level"
    compare "$work/bytes.mjs"
    compare "$PWD/typed.cjs"
    compare "$PWD/bigint.cjs"
    if [[ -n ${SILKJS_RUNTIME_TESTS:-} ]]; then
      compare "$SILKJS_RUNTIME_TESTS/buffer-codecs-smoke.cjs"
    fi
    echo "binary runtime $backend -O$level matched Node"
  done
done
