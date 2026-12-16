// Build and compare both compilers on the same adapter. Hashes are deliberately
// local to a run because shader precision varies between GPU implementations.
import {spawnSync} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import './slab.test.mjs'

const budgets = {core:[512000,200000,17],motion:[14000000,6000000,14],showcase:[Infinity,Infinity,14],smoke:[Infinity,Infinity,6]}
let reference
for (const backend of ['direct','llvm']) {
  if(!process.argv.includes('--no-build')){
    const build = spawnSync('sh',['gfx/wasm/build.sh','all',backend],{stdio:'inherit'})
    assert.equal(build.status,0)
  }
  for(const [name,[raw,gz,n]] of Object.entries(budgets)){
    const bytes=readFileSync('build/wasm/'+backend+'/gfx-'+name+'.wasm')
    const compressed=gzipSync(bytes).length
    assert.ok(bytes.length<=raw&&compressed<=gz)
    const mod=new WebAssembly.Module(bytes)
    const names=WebAssembly.Module.exports(mod).filter(x=>x.name.startsWith('gfx_'+name+'_'))
    assert.equal(names.length,n)
    console.log(backend,name,bytes.length,'bytes,',compressed,'gzip')
  }
  const test = spawnSync(process.execPath,['gfx/wasm/qa.mjs',backend],{encoding:'utf8',stdio:['ignore','pipe','inherit']})
  console.log(test.stdout.trim())
  assert.equal(test.status,0)
  if (reference) assert.equal(reference,test.stdout)
  reference=test.stdout
}
