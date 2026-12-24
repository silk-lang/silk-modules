// Run after check.sh for each backend. Reads the original upstream compiler
// without linking it into the Silk package or the Vite plugin.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createCompiler } from './compiler.mjs'

const js = resolve(process.argv[2] || '../modules', 'silk-ui/modules/js')
const { compileStylesheet: upstream } = await import(pathToFileURL(resolve(js, 'packages/vite/src/compiler.js')))
const direct = createCompiler('build/wasm/direct/css.wasm')
const llvm = createCompiler('build/wasm/llvm/css.wasm')
const paths = [
  'css/fixtures/plain.css',
  'css/fixtures/tailwind-small.css',
  'css/fixtures/tailwind-app.css',
  ...['text-showcase/src/showcase.css', 'text-showcase/web/page.css',
    'effect-ui-showcase/src/app.css', 'react-counter/web/page.css'].map(p => resolve(js, 'examples', p)),
]
for (const path of paths) {
  const css = readFileSync(path, 'utf8')
  const original = upstream(css)
  const result = direct(css)
  assert.deepEqual(result, llvm(css), path)
  // VCS omits whitespace immediately before the opening brace.
  assert.deepEqual(result.diagnostics, original.diagnostics.map(d =>
    d.kind === 'selector' ? { ...d, feature: d.feature.trimEnd() } : d), path)
  console.log(path, result.bytes.length, 'VCS bytes,', result.diagnostics.length, 'diagnostics')
}
