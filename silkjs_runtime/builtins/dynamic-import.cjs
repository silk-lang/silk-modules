'use strict';
// All files appear after entry compilation. Load through the same ESM
// linker as startup imports, including the already evaluated graph.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'silk-dynamic-'))
const write = (name, body) => fs.writeFileSync(path.join(root, name), body)
const later = () => new Promise(resolve => setImmediate(resolve))

async function run() {
  let missing
  try { await import(path.join(root, 'a.mjs')) } catch (e) { missing = e }
  assert.ok(missing)
  write('a.mjs', `
    import { read } from './b.mjs'
    import { basename } from 'node:path'
    export let n=7
    export function inc(){ ++n }
    export function get(){ return read() }
    export const file=basename(import.meta.url)
  `)
  write('b.mjs', "import { n } from './a.mjs'; export function read(){ return n }")
  for (let i=0;i<32;i++) { const drop=()=>i; drop() }
  const a = await import(path.join(root, 'a.mjs'))
  const loadFromScript = Function('name', 'return import(name)')
  assert.equal(await loadFromScript(path.join(root, 'a.mjs')), a)
  assert.equal(a.get(), 7)
  assert.equal(a.file, 'a.mjs')
  a.inc()
  assert.equal(a.n, 8)
  if (typeof gc === 'function') { gc(); await later() }

  // A failed star expansion must leave existing namespaces and bindings
  // intact. Later imports must still resolve and initialize normally.
  write('bad.mjs', "import { missing } from './a.mjs'; export default missing")
  let failed
  try { await import(path.join(root, 'bad.mjs')) } catch (e) { failed = e }
  assert.ok(failed)
  assert.equal(a.get(), 8)
  write('c.mjs', "export * from './a.mjs'; import v from './helper.cjs'; export default v")
  write('helper.cjs', "module.exports=require('./data.json').answer")
  write('data.json', '{"answer":42}')
  const c = await import(path.join(root, 'c.mjs'))
  assert.equal(c.default, 42)
  assert.equal(c.inc, a.inc)
  c.inc()
  if (typeof gc === 'function') { gc(); await later() }
  assert.equal(a.n, 9)
  assert.equal(c.n, 9)
  assert.equal(c.get(), 9)
  assert.equal(await import(path.join(root, 'a.mjs')), a)
  console.log('Dynamic import, cyclic live bindings and late CommonJS factories passed')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
  .finally(() => fs.rmSync(root, { recursive: true, force: true }))
