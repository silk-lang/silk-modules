import {createGfx} from './web/gfx.mjs'
import {createGfxShowcase} from './web/gfx-showcase.mjs'
import {createGfxMotion} from './web/gfx-motion.mjs'
import {WebGPUHost} from './web/host.mjs'
import {globals,create} from 'webgpu'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

Object.assign(globalThis,globals)
const gpu = create(['backend=vulkan'])
const backend = process.argv[2] ?? 'direct'
const errors = []
const options = (kind,width=128,height=128) => ({
  width,height,gpu,useCanvas:false,
  wasmBytes:readFileSync('build/wasm/'+backend+'/gfx-'+kind+'.wasm'),
  onError:e=>{errors.push(e.message);console.error(e.message)},
})
const hash = pixels => createHash('sha256').update(pixels).digest('hex').slice(0,16)
async function close(app) {
  assert.deepEqual(await app.dispose(),{liveHandles:0,pendingCallbacks:0,allocations:0})
  assert.deepEqual(errors,[])
}
async function showcase() {
  const app = await createGfxShowcase(options('showcase',256,160))
  try {
    const initial = app.setFont(readFileSync('fonts/fixtures/RobotoFlex.subset.ttf'))
    const triangles = app.setText('Vel',620,0.28,0.016)
    assert.ok(initial>30 && triangles>30)
    const {wgsl,wgslBytes} = app.updateShaderGraph(3.2,0.9,1)
    assert.equal(wgslBytes,wgsl.length)
    assert.match(wgsl,/fn fs_main/)
    app.render({timeSec:0.23})
    const first = hash(await app.host.readPixels())
    assert.notEqual(wgsl,app.updateShaderGraph(1.7,1.9,2).wgsl)
    app.render({timeSec:0.23})
    const second = hash(await app.host.readPixels())
    assert.notEqual(first,second)
    app.resize(193,117)
    app.render({timeSec:0.31,camDist:4,moodId:2,bloom:false})
    assert.equal((await app.host.readPixels()).length,193*117*4)
    console.log('showcase',initial,triangles,hash(wgsl),first,second)
  } finally { await close(app) }
}
async function core() {
  const app = await createGfx(options('core'))
  try {
    assert.equal(app.deviceGen(),1n)
    app.renderFrame(0)
    app.resize(192,96)
    for (const n of [4096,65536,262144]) {
      const pattern = Uint8Array.from({length:n},(_,i)=>(i*19)&255)
      app.slab.write(pattern)
      assert.deepEqual(app.slab.read(n),pattern)
    }
    assert.ok(app.slab.reacquisitions>=2)
    const rb = await app.renderReadback(0.2)
    const pixel = (x,y)=>[...rb.pixels.slice((y*192+x)*4,(y*192+x)*4+4)]
    assert.deepEqual(pixel(12,12),[0,255,255,255])
    assert.deepEqual(pixel(190,94),[10,15,31,255])
    let lit=0
    for (let y=24;y<72;y++) for(let x=48;x<144;x++) if(pixel(x,y)[0]>60)lit++
    assert.ok(lit>200)
    const heap=app.metrics.heapBytes()
    const begin=performance.now()
    for(let i=0;i<10;i++) assert.equal(app.renderFrame(i/30).uploadBytes,256)
    const avg=(performance.now()-begin)/10
    console.error('core ms', {compile:app.metrics.compileMs,ready:app.metrics.readyMs,first:app.metrics.firstFrameMs,steady:avg})
    assert.equal(heap,app.metrics.heapBytes())
    app.resize(135,99)
    const first=hash((await app.renderReadback(0.2)).pixels)
    const expected=[]
    app.host.options.onError=e=>expected.push(e.message)
    app.triggerValidationError()
    for(let i=0;i<150&&!expected.length;i++) await delay(10)
    assert.ok(expected.length>0)
    app.host.options.onError=e=>errors.push(e.message)
    app.simulateLoss()
    assert.ok(app.isLost())
    await app.recreate()
    assert.equal(app.deviceGen(),2n)
    assert.ok(app.checkStaleHandle() && !app.isLost())
    assert.equal(first,hash((await app.renderReadback(0.2)).pixels))
    console.log('core',lit,first)
  } finally { await close(app) }
}
async function motion() {
  const app=await createGfxMotion(options('motion',512,160))
  try {
    app.addFont(readFileSync('fonts/fixtures/Amiri-Regular.subset.ttf'),'Amiri')
    for(let id=1;id<=4;id++) await app.runFixture(id)
    app.resize(384,192)
    await app.runFixture(4)
    const grid=hash(await app.host.readPixels())
    app.renderPbrDemo(0.2)
    const pbr=hash(await app.host.readPixels())
    assert.notEqual(grid,pbr)
    console.log('motion',grid,pbr)
  } finally { await close(app) }
}
async function smoke() {
  const opts=options('smoke')
  const host=new WebGPUHost(opts,'smoke')
  const {instance}=await WebAssembly.instantiate(opts.wasmBytes,host.bindings())
  host.attach(instance)
  const e=instance.exports
  const token=e.gfx_smoke_create(128,128)
  try {
    await host.drain()
    assert.equal(e.gfx_smoke_poll(token),1)
    for(let i=0;i<2;i++){
      assert.equal(e.gfx_smoke_render(token),1)
      await host.drain()
      assert.equal(e.gfx_smoke_idle_poll(token),1)
    }
    assert.equal(e.gfx_smoke_last_error_code(token),0)
    console.log('smoke',hash(await host.readPixels()))
  } finally {
    assert.equal(e.gfx_smoke_dispose(token),0)
    host.assertClean()
    assert.deepEqual(errors,[])
  }
}
const tests = {core,smoke,showcase,motion}
for (const name of process.argv.length>3 ? process.argv.slice(3) : Object.keys(tests)) await tests[name]()
