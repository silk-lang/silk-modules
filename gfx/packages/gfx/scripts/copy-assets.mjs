import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repo = resolve(pkg,'../../..')
const target = resolve(pkg,'src/assets')
const output = resolve(pkg,'dist/assets')
mkdirSync(target,{recursive:true})
mkdirSync(output,{recursive:true})

// Both compilers emit freestanding env.* functions. Package them under the
// existing webgpu/math namespaces without rewriting any code or function IDs.
function namespaced(bytes) {
  let i=8
  function uint(){
    let n=0,s=0
    for(;;){
      const b=bytes[i++]
      if(b===undefined||s>28)throw new Error('Bad WebAssembly section')
      n|=(b&127)<<s
      if(!(b&128))return n
      s+=7
    }
  }
  function leb(n){return n<128?[n]:[(n&127)|128,...leb(n>>>7)]}
  function str(){const n=uint();i+=n;return bytes.subarray(i-n,i).toString()}
  function name(s){return [...leb(s.length),...Buffer.from(s)]}
  while(i<bytes.length){
    const from=i
    const id=bytes[i++],size=uint(),end=i+size
    if(id!==2){i=end;continue}
    const count=uint(),entries=leb(count)
    for(let j=0;j<count;j++){
      const module=str(),fn=str()
      if(!['env','math','host'].includes(module)||bytes[i++]!==0)throw new Error('Unexpected non-host import')
      const ns=typeof Math[fn]==='function'?'math':'webgpu'
      entries.push(...name(ns),...name(fn),0,...leb(uint()))
    }
    const result=Buffer.concat([bytes.subarray(0,from),Buffer.from([id,...leb(entries.length),...entries]),bytes.subarray(end)])
    if(i!==end||!WebAssembly.validate(result))throw new Error('Invalid WebAssembly import table')
    return result
  }
  throw new Error('Missing host import section')
}
for(const name of ['gfx-scene.wasm','gfx-full.wasm']){
  const bytes=readFileSync(resolve(repo,'build/wasm',process.env.GFX_BACKEND??'direct',name))
  let wasm=namespaced(bytes)
  if(name==='gfx-full.wasm'){
    const ui=readFileSync(resolve(repo,'build/wasm',process.env.GFX_BACKEND??'direct','gfx-ui.wasm'))
    const tag=Buffer.from('silk.silkui')
    let size=ui.length+1+tag.length
    const header=[0]
    while(size>=128){header.push((size&127)|128);size>>>=7}
    header.push(size,tag.length)
    wasm=Buffer.concat([wasm,Buffer.from(header),tag,ui])
  }
  // The Studio frame pipeline guest rides along in a custom section of the
  // full profile. It does not fit the 1 MiB budget of the core profile yet.
  const studioPath=resolve(repo,'build/wasm',process.env.GFX_BACKEND??'direct','gfx-studio.wasm')
  let studio
  try{studio=readFileSync(studioPath)}catch{}
  if(studio&&name==='gfx-full.wasm'){
    const tag=Buffer.from('silk.studio')
    let size=studio.length+1+tag.length
    const header=[0]
    while(size>=128){header.push((size&127)|128);size>>>=7}
    header.push(size,tag.length)
    wasm=Buffer.concat([wasm,Buffer.from(header),tag,studio])
  }
  writeFileSync(resolve(target,name),wasm)
  copyFileSync(resolve(target,name),resolve(output,name))
}
for(const [name,from] of [['engine.mjs'],['host.mjs'],['heap.mjs'],['shaders.mjs'],['studio.mjs'],
  ['webgpu-host.mjs','gpu/browser/host.mjs'],['generated_schema.mjs','gpu/browser/generated_schema.mjs']]){
  copyFileSync(resolve(repo,from??'gfx/wasm/web/'+name),resolve(target,name))
  copyFileSync(resolve(target,name),resolve(output,name))
}
