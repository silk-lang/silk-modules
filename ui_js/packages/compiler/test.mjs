// Adapted from @silkui/vite/test/compiler.test.js. The byte format is VCS1.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { compileStylesheet as compile, createCompiler } from './compiler.mjs'

const file = process.env.SILK_CSS_WASM
const text = bytes => new TextDecoder().decode(bytes)
const strict = { strict: true }
const sample = '@layer theme, utilities; @layer theme { :root { --gap: 4px } } ' +
  '@layer utilities { .card:hover { padding: calc(var(--gap) * 2); color: color-mix(in oklch, red 30%, blue) } } ' +
  '@media (min-width: 10px) { .card { display: flex } }'
const first = compile(sample, strict)
const saved = first.bytes.slice()
assert.equal(text(saved.slice(0, 4)), 'VCS\x01')
assert.equal(new DataView(saved.buffer).getUint32(4, true), saved.length)
assert.deepEqual(first.diagnostics, [])
assert.deepEqual(compile(sample).bytes, saved)
assert.equal(text(saved).includes(sample), false)
assert.equal(compile('').bytes.length, 16)

function dropped(source, diagnostics) {
  const result = compile(source)
  assert.deepEqual(result.diagnostics, diagnostics)
  assert.throws(() => compile(source, strict), error => {
    assert.deepEqual(error.diagnostics, diagnostics)
    return true
  })
  return result.bytes
}

const unknown = { kind: 'property', feature: 'made-up-property', count: 2 }
const bytes = dropped('.a { made-up-property: 1 } .b { made-up-property: 2 }', [unknown])
assert.equal(text(bytes).includes('made-up-property'), false)
assert.equal(new DataView(bytes.buffer).getUint32(12, true), 0)
assert.deepEqual(compile('.valid { width: 3px }', strict).diagnostics, [])
const dense = compile('a{}'.repeat(20000), strict)
assert.equal(dense.bytes.length, 16 + 20000 * 10)
assert.ok(compile(readFileSync('css/fixtures/tailwind-app.css', 'utf8')).bytes.length > first.bytes.length)
assert.deepEqual(first.bytes, saved)

for (const source of [
  '.card { &::before { content: ""; } &::after { content: attr(data-label, "fallback"); color: red; } }',
  '.card::before { content: counter(item); }',
  '.card { container: card / inline-size; width: 10cqw; height: 20cqh; padding: 1cqi 2cqb; margin: 1cqmin 2cqmax; } ' +
    '@container card (width > calc(10em + 1px)) and ((height > 20px) or unknown(value)) { .child { width: 50cqw } }',
  '.list::marker{color:green}.input::placeholder{color:red}.input::selection{color:white;background-color:blue}' +
    '.scroll::-webkit-scrollbar{width:8px}.scroll::-webkit-scrollbar-thumb{background-color:gray}' +
    '.scroll::-webkit-scrollbar-track{background-color:white}',
  '@layer fonts { @media (width > 300px) { @font-face { font-family: "Brand Face"; ' +
    'src: local("Brand Full"), url("fonts/brand.woff2") format("woff2"); font-weight: 100 900; ' +
    'font-width: 75% 125%; font-style: oblique -10deg 20deg; unicode-range: U+0-FF, U+4??; font-display: swap; } } }',
]) {
  const result = compile(source, strict)
  assert.deepEqual(result.diagnostics, [])
  assert.deepEqual(compile(source).bytes, result.bytes)
}

dropped('.card::before { content: url(icon.png); }', [{ kind: 'feature', feature: 'content', count: 1 }])
dropped('.card::before:hover { color: red }', [{ kind: 'feature', feature: 'pseudo-element state', count: 1 }])
dropped('.input::file-selector-button{color:red}.modal::backdrop{color:blue}', [
  { kind: 'feature', feature: 'file-selector-button', count: 1 },
  { kind: 'feature', feature: 'backdrop', count: 1 },
])

const faces = '@font-face{font-family:Brand;src:local("Full Name"),url("../fonts/a b.ttf") format("truetype"),' +
  'url("https://cdn.example/b.woff2")}'
const seen = []
const result = compile(faces + '.a{background-image:url(unrelated.png)}', {
  strict: true,
  resolveUrl: url => {
    seen.push(url)
    return new URL(url, 'https://app.example/styles/main.css').href
  },
})
assert.deepEqual(seen, ['../fonts/a b.ttf', 'https://cdn.example/b.woff2'])
for (const token of ['https://app.example/fonts/a%20b.ttf', 'https://cdn.example/b.woff2', 'Full Name', 'unrelated.png'])
  assert.ok(text(result.bytes).includes(token))
const failure = new Error('asset missing')
assert.throws(() => compile(faces, { resolveUrl() { throw failure } }), error => error === failure)
assert.throws(() => compile(faces, { resolveUrl: async () => 'bad' }), /must return a string/)
assert.throws(() => compile(faces, { resolveUrl: () => compile('') }), /cannot run inside resolveUrl/)
assert.deepEqual(compile(faces, strict).diagnostics, [])
const escapes = compile('@font-face{font-family:X;src:url("font\\20 file.ttf")}', {
  resolveUrl(url) { assert.equal(url, 'font file.ttf'); return '字"\\\n.ttf' },
})
assert.ok(text(escapes.bytes).includes('url("字\\"\\\\\\a .ttf")'))

const keyframes = '@keyframes pan { from { background-position: 0 0 } to { background-position: 100% 0; opacity: 0 } } ' +
  '@keyframes hue { to { filter: hue-rotate(360deg); opacity: 0 } }'
assert.deepEqual(compile(keyframes, strict).diagnostics, [
  { kind: 'animation', feature: 'pan: background-position', count: 1 },
])

// Exercise the actual JS -> VCS1 -> native cascade boundary, including
// edits to child records changing the offsets of all subsequent rules.
const app = '@layer base { @media (min-width: 500px) { ' + faces + ' .card{--w:12px;width:var(--w);' +
  'made-up-property:2;color:red!important;-webkit-user-select:none} } }'
const appResult = compile(app, { resolveUrl: url => new URL(url, 'https://app.example/styles/main.css').href })
assert.deepEqual(appResult.diagnostics, [{ ...unknown, count: 1 }])
if (file) {
  const isolated = createCompiler(new WebAssembly.Module(readFileSync(file)))
  assert.deepEqual(isolated(sample), first)
}
if (process.argv[2]) writeFileSync(process.argv[2], appResult.bytes)
console.log('VCS1 compiler checks passed')
