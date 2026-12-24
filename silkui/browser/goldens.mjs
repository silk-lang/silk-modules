// Compare real CPU pixels from the browser guest to the original Silk PNGs.
// These images are distinct from the renderer's CPU versus GPU comparison.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { instantiate } from '../../fonts/wasm/runtime.mjs'

const guest = await instantiate(readFile(process.argv[2]))
const root = path.join(process.env.MODULES || '../modules','silk-ui/modules/tree/tests/goldens')
const results = []
const names = ['card-list','form','inbox','editor']
for (const [index,name] of names.entries()) {
  const {status:id,outputs} = guest('golden_start',[],[index])
  assert.ok(id)
  const slots = new Map(outputs)
  const [width,height] = new Uint32Array(slots.get(0).buffer)
  const actual = slots.get(2)
  assert.equal(actual.length,width*height*4)
  guest('sample_drop',[],[id])
  const summary = await readFile(path.join(root,name+'.txt'),'utf8')
  assert.equal(new TextDecoder('utf-8',{fatal:true}).decode(slots.get(3)),summary,name+' description')
  const png = await readFile(path.join(root,name+'.png'))
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16),width)
  assert.equal(png.readUInt32BE(20),height)
  assert.equal(png.subarray(24,29).toString('hex'),'0806000000')
  const parts = []
  for (let at=8; at<png.length;) {
    const n = png.readUInt32BE(at)
    if (png.toString('ascii',at+4,at+8)==='IDAT') parts.push(png.subarray(at+8,at+8+n))
    at += n+12
  }
  const stride = 4*width+1
  const pixels = inflateSync(Buffer.concat(parts),{maxOutputLength:height*stride})
  assert.equal(pixels.length,height*stride)
  let changed = 0, peak = 0, sum = 0
  for (let y=0;y<height;y++) {
    // All four checked-in the original Silk goldens are unfiltered RGBA8.
    assert.equal(pixels[y*stride],0)
    for (let x=0;x<width;x++) {
      let diff = 0
      for (let c=0;c<4;c++) {
        const d = Math.abs(actual[(y*width+x)*4+c]-pixels[y*stride+1+x*4+c])
        sum += d
        diff = Math.max(diff,d)
      }
      peak = Math.max(peak,diff)
      if (diff!==0) changed++
    }
  }
  results.push({name,width,height,changed,peak,mean:sum/actual.length})
}
console.table(results)
if (process.argv[3]) await writeFile(process.argv[3],JSON.stringify(results,null,2)+'\n')
if (results.some(r=>r.changed)) process.exitCode = 1
