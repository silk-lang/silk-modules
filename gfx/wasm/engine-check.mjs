import {Calls} from '../../ui_js/web/browser/wire.mjs'
import {UiWireBuilder} from './web/demos/ui-wire.js'
import {create,globals} from 'webgpu'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as gfx from '../packages/gfx/dist/index.js'
import {EngineHost} from '../packages/gfx/dist/assets/engine.mjs'

Object.assign(globalThis,globals)
const gpu=create(['backend=vulkan'])
Object.defineProperty(navigator,'gpu',{configurable:true,value:gpu})
// Exercise presentation on a real COPY_DST texture in the headless driver.
class Surface {
  getContext(){return this}
  configure({device,format,usage}){
    this.unconfigure()
    this.device=device
    this.texture=device.createTexture({format,size:[this.width,this.height],usage:usage|GPUTextureUsage.COPY_SRC})
  }
  getCurrentTexture(){return this.texture}
  unconfigure(){this.texture?.destroy()}
  async pixels(){
    const d=this.device
    const enc=d.createCommandEncoder()
    const bytesPerRow=Math.ceil(this.width/64)*256
    const buf=d.createBuffer({size:bytesPerRow*this.height,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    enc.copyTextureToBuffer({texture:this.texture},{buffer:buf,bytesPerRow},[this.width,this.height])
    d.queue.submit([enc.finish()])
    await buf.mapAsync(GPUMapMode.READ)
    const result=new Uint8Array(buf.getMappedRange()).slice()
    buf.destroy()
    return result
  }
  async hash(){return createHash('sha256').update(await this.pixels()).digest('hex').slice(0,16)}
}
// Remember the Wasm host to confirm which renderer drew a frame.
let lastHost
const studioFrame=EngineHost.prototype.studioFrame
EngineHost.prototype.studioFrame=function(...a){lastHost=this;return studioFrame.apply(this,a)}
const view={timeSec:0,aspect:1,camera:gfx.Camera.defaultCamera,sun:gfx.Light.defaultSunLight,postfx:gfx.PostFx.defaultPostFx,lights:[]}
for(const profile of ['core','full']){
  const canvas=new Surface(),errors=[]
  const e=await gfx.createEngine({profile,width:128,height:128,canvas,
    fetchBytes:async url=>readFileSync(new URL(url)),onUncapturedError:m=>{errors.push(m);console.error(m)}})
  try {
    assert.equal(e.instances.reserve(1000),undefined)
    assert.equal(e.instances.set(0,{geometry:'torus',material:gfx.Material.defaultMaterial}),undefined)
    e.instances.setTransform(0,0,1,0,0.5,0.23,0,2,2,2)
    assert.equal(e.instances.compose(1),undefined)
    assert.equal(e.instances.models()[13],1)
    assert.equal(e.instances.render(view,1),undefined)
    const a=await canvas.hash()
    const frame={...view,meshes:[{geometry:'box',modelMat4:gfx.Mat4.identity,material:gfx.Material.defaultMaterial}]}
    e.renderFrame(frame)
    const b=await canvas.hash()
    assert.notEqual(a,b)
    // The last eight lights are out of range. Going from the linear path
    // to 8x4x8 cluster masks must leave every rendered channel unchanged.
    const lights=Array.from({length:24},(_,i)=>gfx.Light.makePointLight(
      {x:i<16?(i%4-1.5)*0.4:20,y:Math.floor(i/4)*0.4-0.6,z:0.9},
      {x:0.2,y:0.65,z:0.9},{range:0.8,intensity:0.08}))
    e.renderFrame({...frame,lights:lights.slice(0,16)})
    const linear=await canvas.hash()
    assert.notEqual(linear,b)
    e.renderFrame({...frame,lights})
    assert.equal(await canvas.hash(),linear)
    e.loadFont(readFileSync('fonts/fixtures/RobotoFlex.subset.ttf'))
    const metrics=e.setText(0,'Vel',{weight:600,depth:0.2,bevel:0.01})
    assert.ok(metrics.triangleCount>30)
    e.renderFrame({...view,meshes:[{...frame.meshes[0],geometry:'text3d',textSlot:0}]})
    const c=await canvas.hash()
    assert.notEqual(b,c)
    console.log(profile,a,b,c,metrics.triangleCount)
    e.clearText(0)
    if(profile==='full'){
      const id=e.createSvgSurface('<svg width="64" height="64"><rect width="64" height="64" fill="red"/></svg>',64,64)
      e.setOverlaySurfaces([id])
      e.renderFrame(frame)
      const pix=await canvas.pixels()
      assert.deepEqual([...pix.slice(0,4)],[255,0,0,255])
      assert.ok(e.svgHitTest(id,10,10).hit)
      const mesh=e.extrudeSvg('<svg width="64" height="64"><rect x="4" y="4" width="56" height="44" fill="blue"/></svg>',{
        mode:'SecureStatic',width:64,height:64,depth:0.1,bevelSize:0.01,bevelSegments:1,scale:0.02,fallbackPlane:false,
      })
      assert.ok(mesh.triangleCount>0)
      e.setOverlaySurfaces([])
      e.setSparseDraws([{mesh:mesh.mesh,albedoSurface:id,premultipliedAlbedo:true,
        modelMat4:gfx.Mat4.identity,material:gfx.Material.defaultMaterial,doubleSided:true,
        castShadows:true,unlit:true,transparent:false}])
      e.renderFrame({...view,meshes:[]})
      const sparse=await canvas.pixels()
      assert.ok(sparse.some((v,i)=>i%4===0&&v>128))
      e.renderFrame({...frame,lights:lights.slice(0,16)})
      const mixed=await canvas.hash()
      e.renderFrame({...frame,lights})
      assert.equal(await canvas.hash(),mixed)
      e.setSparseDraws([])
      e.destroyCustomMesh(mesh.mesh)
      // A textured custom quad keeps its albedo across text, layer and resize changes.
      const split=e.createSvgSurface('<svg width="64" height="64"><rect width="32" height="64" fill="red"/><rect x="32" width="32" height="64" fill="lime"/></svg>',64,64)
      const quad=new Float32Array(48)
      ;[[-1,-1,0,1],[1,-1,1,1],[1,1,1,0],[-1,1,0,0]].forEach(([x,y,u,v],n)=>quad.set([x,y,0,0,0,1,u,v,1,0,0,1],n*12))
      const qm=e.createCustomMesh(quad,new Uint32Array([0,1,2,0,2,3]))
      e.setSparseDraws([{mesh:qm,albedoSurface:split,premultipliedAlbedo:true,modelMat4:gfx.Mat4.identity,
        material:gfx.Material.defaultMaterial,doubleSided:true,castShadows:false,unlit:true,transparent:false}])
      const host=lastHost,before=host?.studioFrames??0
      const sides=async()=>{
        const p=await canvas.pixels(),w=canvas.width,row=(canvas.height>>1)*Math.ceil(w/64)*256
        const at=x=>[...p.slice(row+x*4,row+x*4+3)]
        return [at(Math.floor(w*0.4)),at(Math.floor(w*0.6))]
      }
      const isSplit=([l,r])=>l[0]>l[1]+100&&r[1]>r[0]+100
      e.renderFrame({...view,meshes:[]})
      assert.ok(isSplit(await sides()),'textured sparse draw: '+JSON.stringify(await sides()))
      e.setText(1,'Vel',{weight:600,depth:0.2,bevel:0.01})
      e.setOverlaySurfaces([])
      e.renderFrame({...view,meshes:[{...frame.meshes[0],geometry:'text3d',textSlot:1,modelMat4:gfx.Mat4.translation?.(0,0,-5)??frame.meshes[0].modelMat4}]})
      e.renderFrame({...view,meshes:[]})
      assert.ok(isSplit(await sides()),'after text: '+JSON.stringify(await sides()))
      e.resize(96,96)
      e.renderFrame({...view,meshes:[]})
      assert.ok(isSplit(await sides()),'after resize: '+JSON.stringify(await sides()))
      e.resize(128,128)
      if(host?.studio)assert.ok(host.studioFrames-before>=4&&host.studioSparseCount===1,'studio path: '+host.studioLast)
      e.clearText(1)
      e.setSparseDraws([])
      e.destroyCustomMesh(qm)
      e.destroySurface(split)
      const ui=e.createUiSurface(64,64)
      const wire=new Calls()
      wire.op(1,1);wire.u32(0)
      wire.op(7,1);wire.u32(0);wire.text('width:64px;height:64px;background-color:#00ff00')
      wire.op(4,1)
      e.uiApplyMutations(ui,wire.bytes.slice(0,wire.length))
      assert.equal(e.uiHitSnapshot(ui).length,1)
      assert.equal(e.uiHitTest(ui,10,10),1)
      e.connectSurfaces(id,ui)
      assert.throws(()=>e.connectSurfaces(ui,id))
      e.setOverlaySurfaces([ui])
      e.renderFrame(frame)
      assert.deepEqual([...(await canvas.pixels()).slice(0,4)],[0,255,0,255])
      e.destroySurface(ui)
      e.destroySurface(id)
      // Stacking, pointer-events and text from lib/gfx/web/demos/worker-swarm
      // and typography-extrusion. The mirror lists hit targets topmost first.
      e.registerFont(readFileSync(new URL('../../ui_bench_chat/fonts/Inter-Regular.ttf',import.meta.url)))
      const card='position: absolute; top: 10px; width: 60px; height: 30px;'
      const stack=e.createUiSurface(128,128)
      const build=(top10,first)=>{
        const w=new UiWireBuilder()
        if(first){
          w.createBox(1).setRoot(1).setFontFamily(1,'Inter').setStyle(1,'width: 100%; height: 100%; position: relative;')
          w.createBox(10).append(1,10).createBox(20).append(1,20)
          w.createBox(22).setStyle(22,'pointer-events: none;').append(20,22)
          w.createText(21).setText(21,'Mirror mirror on the wall, who is the fairest of them all').append(22,21)
        }
        return w.setStyle(10,card+` left: 10px; z-index: ${top10?5:1};`).setStyle(20,card+` left: 40px; z-index: ${top10?1:5};`).finish()
      }
      e.uiApplyMutations(stack,build(false,true))
      const order=()=>e.uiHitSnapshot(stack).map(v=>v.nodeId)
      assert.deepEqual(order(),[20,10,1])
      e.uiApplyMutations(stack,build(true,false))
      assert.deepEqual(order(),[10,20,1])
      const text=e.extrudeUiSurface(stack,{depth:0.1,bevelSize:0,bevelSegments:0,scale:0.01,timeSec:0})
      assert.ok(text.lineCount>=3&&text.glyphCount>=40&&text.triangleCount>0,`lines ${text.lineCount} glyphs ${text.glyphCount} triangles ${text.triangleCount}`)
      e.destroyCustomMesh(text.mesh)
      e.destroySurface(stack)
    }
    await e.gpuIdle()
    assert.deepEqual(errors,[])
  } finally {e.dispose()}
}
delete navigator.gpu
