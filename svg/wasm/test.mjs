// In-process browser API test and full native-versus-WebAssembly oracle.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { SvgRenderer, SvgRenderError, unpremultiply } from './svg.mjs'

const [native, ...paths] = process.argv.slice(2)
assert.ok(native && paths.length, 'usage: node svg/wasm/test.mjs NATIVE GUEST.wasm ...')
const fonts = [
  'NotoSans-Regular.subset.ttf', 'NotoMono-Regular.subset.ttf', 'MPLUS1p-Regular.subset.ttf',
  'RobotoFlex.subset.ttf', 'NotoSerif-Regular.subset.ttf', 'Amiri-Regular.subset.ttf', 'SvgGlyphs.ttf',
].map(name => readFileSync('fonts/fixtures/' + name))

const root = 'svg/fixtures/'
const cases = readdirSync(root + 'inputs').filter(name => name.endsWith('.svg')).sort()
  .map(name => [name, readFileSync(root + 'inputs/' + name)])
for (const file of readdirSync(root).filter(name => name.endsWith('.pairs')).sort()) {
  const pairs = readFileSync(root + file, 'utf8').trimEnd().split(/^# /m).slice(1)
  for (const pair of pairs) {
    const name = pair.slice(0, pair.indexOf('\n'))
    const xml = pair.slice(name.length + 1, pair.indexOf('\n---\n'))
    cases.push([file + '/' + name, Buffer.from(xml)])
  }
}
assert.equal(cases.length, 441)
// These inputs also have independent reference markup. Run the reference
// through the static native renderer and sample the source inside Wasm.
for (const file of ['animation.frames', 'extended.frames']) {
  for (const pair of readFileSync(root + file, 'utf8').trimEnd().split(/^# /m).slice(1)) {
    const [header, ...lines] = pair.split('\n')
    const [time, name] = header.split(' ')
    const [source, reference] = lines.join('\n').split('\n---\n')
    cases.push([name, Buffer.from(source), +time >= 0 ? { time: +time } : {}, Buffer.from(reference)])
  }
}
const plain = readFileSync(root + 'external/compressed-document.svg')
for (const name of ['gzip-document.svgz', 'zlib-document.svgz', 'gzip-members.svgz']) {
  cases.push([name, readFileSync(root + 'external/' + name), {}, plain])
}
for (const pair of readFileSync('svg/render_harness/fixtures.pairs', 'utf8').trimEnd().split(/^# /m).slice(1)) {
  const [name, ...lines] = pair.split('\n')
  const [source, reference] = lines.join('\n').split('\n---\n')
  cases.push([name, Buffer.from(source), {}, Buffer.from(reference)])
}
assert.equal(cases.length, 653)
const chunks = []
for (const data of [...fonts, ...cases.map(([, bytes, , reference]) => reference ?? bytes)]) {
  const size = Buffer.alloc(4)
  size.writeUInt32LE(data.length)
  chunks.push(size, data)
}
writeFileSync('build/wasm/parity.bin', Buffer.concat(chunks))
execFileSync(native)
const expected = readFileSync('build/wasm/native.rgba')
for (const path of paths) {
  const bytes = readFileSync(path)
  const renderer = await SvgRenderer.instantiate(bytes)
  let at = 0
  let failed = 0
  for (const [name, xml, options] of cases) {
    const width = expected.readUInt32LE(at)
    const height = expected.readUInt32LE(at + 4)
    at += 8
    const ref = expected.subarray(at, at + width * height * 4)
    at += ref.length
    try {
      const actual = renderer.render(xml, fonts, options)
      if (width !== actual.width || height !== actual.height || !ref.equals(actual.pixels)) {
        const first = ref.findIndex((value, i) => value !== actual.pixels[i])
        console.error(name, 'mismatch at byte', first, ref[first], actual.pixels[first])
        failed++
      }
    } catch (error) {
      console.error('render failed for', name)
      throw error
    }
  }
  assert.equal(at, expected.length)
  assert.equal(failed, 0)
  for (const face of ['Sbix.ttf', 'Cbdt.ttf']) {
    const xml = "<svg width='40' height='40'><text y='15' font-size='20'>A</text></svg>"
    const result = renderer.render(xml, [readFileSync('fonts/fixtures/' + face)])
    assert.deepEqual([...result.pixels.slice(8, 12)], [0, 200, 0, 255])
    assert.deepEqual([...result.pixels.slice(4 * 617, 4 * 618)], [0, 0, 220, 255])
  }
  const initial = [fonts[0]]
  const box = "<svg width='10' height='5'><rect width='5' height='5' fill='red'/></svg>"
  assert.throws(() => renderer.render(box, initial, { time: NaN }), TypeError)
  const scaled = renderer.render(box, initial, { width: 40 })
  assert.equal(scaled.width, 40)
  assert.equal(scaled.height, 20)
  assert.equal(scaled.pixels[4 * 19 + 3], 255)
  assert.equal(scaled.pixels[4 * 20 + 3], 0)
  const fitted = renderer.render("<svg viewBox='0 0 2 3'/>", initial, { viewportWidth: 200, viewportHeight: 300 })
  assert.equal(fitted.width, 200)
  assert.equal(fitted.height, 300)
  assert.deepEqual([...unpremultiply([64, 128, 32, 128])], [128, 255, 64, 128])
  for (const [source, files, options, status] of [
    ['<svg>', initial, {}, 1], [Uint8Array.of(255), initial, {}, 1],
    [box, [], {}, 2], [box, [Uint8Array.of(0)], {}, 2],
    [box, initial, { width: 65536, height: 65536 }, 3],
  ]) assert.throws(() => renderer.render(source, files, options), e => e instanceof SvgRenderError && e.status === status)
  const module = new WebAssembly.Module(bytes)
  const second = await SvgRenderer.instantiate(module)
  assert.deepEqual(second.render(box, initial), renderer.render(box, initial))
  console.log(path, cases.length, 'native RGBA images matched, sizing and error checks passed')
}
