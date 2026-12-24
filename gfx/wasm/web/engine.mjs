// Device owner for the two @silkui/gfx engine profiles. Geometry, packets,
// grouping, culling, lighting and shader sources come from the Silk guest.
import {WebGPUHost} from './host.mjs'
import {createStudio} from './studio.mjs'

const layout={arrayStride:48,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},
  {shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x2'},
  {shaderLocation:3,offset:32,format:'float32x4'}]}
const blend={color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}
const composite=`
@group(0) @binding(0) var tex:texture_2d<f32>;
@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var<uniform> model:mat4x4f;
struct V { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn vs_main(@builtin(vertex_index) n:u32) -> V {
  let xy=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1),vec2f(-1,1));
  let p=xy[n];
  return V(model*vec4f(p,0,1),p*vec2f(0.5,-0.5)+0.5);
}
@fragment fn fs_main(i:V) -> @location(0) vec4f {return textureSample(tex,smp,i.uv);}
`
export class EngineHost extends WebGPUHost {
  constructor(options={}) {
    super(options,'engine')
    this.sources=[]
    this.layers=[]
    this.sparse=[]
    this.onWake=options.onWake
    this.onDeviceLost=options.onDeviceLost
    this.onUncapturedError=options.onUncapturedError
    this.options.onError=e=>this.onUncapturedError?.(e.message)
    // The Studio guest runs the original Silk's frame pipeline on the same device. Without
    // it, or with profile 'compact', the forward renderer below draws frames.
    this.studioWasm=options.profile==='compact'?undefined:options.studioWasm
    this.cpu={}
    this.slots=new Map()
  }
  async idle() {
    await this.drain()
    await this.device?.queue.onSubmittedWorkDone()
  }
  start(w,h) {
    const gpu=this.options.gpu??globalThis.navigator?.gpu
    const epoch=++this.epoch
    this.code=0
    this.wait((async()=>{
      if (!gpu) throw new Error('No WebGPU device')
      const a=await (this.options.prewarm?.adapter??gpu.requestAdapter())
      if (!a) throw new Error('No WebGPU adapter')
      const d=await (this.options.prewarm?.device??a.requestDevice())
      if (epoch!==this.epoch){d.destroy();return}
      this.device=d
      d.lost.then(info=>{
        if(this.epoch===epoch) {
          this.lost=true
          this.code=-1
          this.onDeviceLost?.(info.reason,info.message)
        }
      })
      d.addEventListener('uncapturederror',ev=>{
        ev.preventDefault?.()
        if (this.epoch===epoch)this.onUncapturedError?.(ev.error.message)
      })
      d.pushErrorScope('validation')
      if (this.canvas)this.context=this.canvas.getContext('webgpu')
      const pipe=(code,format,geometry=true,alpha=false)=>{
        const module=d.createShaderModule({code})
        return d.createRenderPipeline({layout:'auto',
          vertex:{module,entryPoint:'vs_main',buffers:geometry?[layout]:[]},
          fragment:{module,entryPoint:'fs_main',targets:[{format,blend:alpha?blend:undefined}]},
          depthStencil:geometry?{depthWriteEnabled:true,depthCompare:'less',format:'depth24plus'}:undefined})
      }
      this.scene=pipe(this.sources[0],'rgba16float')
      this.shadow=pipe(this.sources[1],'r8unorm')
      this.present=pipe(this.sources[2],'rgba8unorm',false)
      this.composite=pipe(composite,'rgba8unorm',false,true)
      this.sampler=d.createSampler({minFilter:'linear',magFilter:'linear'})
      this.buffer('uniforms',1152,GPUBufferUsage.UNIFORM)
      this.buffer('orbUniforms',224,GPUBufferUsage.UNIFORM)
      this.tex('scratch','r8unorm',512,512)
      for(let i=0;i<3;i++){
        this.tex('map'+i,'depth24plus',512,512,GPUTextureUsage.TEXTURE_BINDING)
        this.buffer('matrix'+i,64,GPUBufferUsage.UNIFORM)
      }
      this.resize(w,h)
      const error=await d.popErrorScope()
      if(error)throw new Error(error.message)
      this.studio=undefined
      if(this.studioWasm){
        // The guest requests its own adapter and device. Hand it this device.
        const shared={requestAdapter:async()=>new Proxy(a,{get(t,k){
          if(k==='requestDevice')return async()=>d
          const v=t[k];return typeof v==='function'?v.bind(t):v
        }})}
        try{
          const studio=await createStudio({gpu:shared,width:w,height:h,wasmBytes:this.studioWasm,
            onError:e=>this.onUncapturedError?.(String(e?.message??e))})
          if(epoch!==this.epoch){studio.dispose();return}
          this.studio=studio
          this.studioSlots=new Map()
          this.studioMeshes=new Map()
          this.studioCustom=new Set()
          this.studioTextures=new Map()
        }catch(e){this.onUncapturedError?.('Studio pipeline unavailable: '+(e?.message??e))}
      }
    })(),()=>{this.code=1;this.gen++;this.lost=false})
  }
  tex(key,format,w,h,usage=0) {
    this.keep(key,this.device.createTexture({size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|usage}))
  }
  bind(pipeline,...args){
    return this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:args.map((v,binding)=>({
      binding,resource:v?.createView?v.createView():v?.mapAsync?{buffer:v}:v,
    }))})
  }
  resize(w,h){
    const u=GPUTextureUsage
    if(this.studio&&(w!==this.width||h!==this.height))this.studio.resize(w,h)
    this.width=w
    this.height=h
    if(this.context){
      this.canvas.width=w
      this.canvas.height=h
      this.context.configure({device:this.device,format:'rgba8unorm',usage:u.RENDER_ATTACHMENT|u.COPY_DST,alphaMode:'premultiplied'})
    }
    this.tex('hdr','rgba16float',w,h,u.TEXTURE_BINDING)
    this.tex('depth','depth24plus',w,h,u.TEXTURE_BINDING)
    this.tex('target','rgba8unorm',w,h,u.COPY_SRC)
    this.postGroup=this.bind(this.present,this.uniforms,this.hdr,this.depth)
  }
  upload(key,bytes,usage) {
    if(usage===GPUBufferUsage.INDEX)this[key+'Count']=bytes.length/4
    if(!this[key]||this[key].size<bytes.byteLength){
      this.buffer(key,Math.max(256,2**Math.ceil(Math.log2(bytes.byteLength))),usage)
      if (key==='packed'||key==='ids') this.group=null
    }
    this.write(this[key],bytes)
  }
  drop(key){
    const v=this[key]
    if(v){v.destroy();this.table.delete(v);delete this[key]}
    if(this.cpu[key]){delete this.cpu[key];this.meshChanged(key.slice(0,-1))}
    if(this.pixels?.[key])delete this.pixels[key]
  }
  // Text slot meshes go to the same slot in the Studio guest. Custom meshes
  // take free slots when a sparse draw first uses them.
  meshChanged(key){
    if(!this.studio)return
    const text=/^text(\d)$/.exec(key)
    if(text)this.studioMesh(+text[1],key)
    for(const [slot,owner] of this.studioSlots)if(owner===key)this.studioSlots.delete(slot)
    // Custom meshes are owned by the guest engine. Upload them again on the
    // next frame that draws them, and release dropped ones now.
    const custom=/^mesh(\d+)$/.exec(key)
    if(custom&&this.studioCustom?.delete(key)&&!this.cpu[key+'v'])this.studio.call('studio_custom_mesh_drop',+custom[1])
  }
  // Sparse draws of custom meshes with their albedo surfaces. The guest keeps
  // meshes and textures across frames, resizes and text or layer changes.
  studioSparse(){
    const records=[]
    const live=new Set()
    for(const draw of this.sparse){
      const key='mesh'+draw.mesh.slot
      const v=this.cpu[key+'v'],i=this.cpu[key+'i']
      if(!v||!i)continue
      if(!this.studioCustom.has(key)){
        this.studio.put(concat(v,i))
        if(this.studio.call('studio_custom_mesh',draw.mesh.slot,v.length/48,i.length/4)<0)return false
        this.studioCustom.add(key)
      }
      let texture=0xffffffff
      const surface=draw.albedoSurface&&this.pixels?.['surface'+draw.albedoSurface.slot]
      if(surface){
        const sk='surface'+draw.albedoSurface.slot
        live.add(sk)
        if(this.studioTextures.get(sk)!==surface.generation){
          this.studio.put(surface.data)
          if(this.studio.call('studio_custom_texture',draw.albedoSurface.slot,surface.w,surface.h)<0)return false
          this.studioTextures.set(sk,surface.generation)
        }
        texture=draw.albedoSurface.slot
      }
      const m=draw.material,{baseColor:c,emissive:e,sheenColor:sh,attenuationColor:at}=m
      const floats=new Float32Array(40)
      floats.set(draw.modelMat4,0)
      floats.set([c.r,c.g,c.b,c.a,e.x,e.y,e.z,m.alphaCutoff,m.metallic,m.roughness,m.clearcoat,m.clearcoatRoughness,
        sh.x,sh.y,sh.z,m.sheenRoughness,m.transmission,m.ior,m.thickness,m.attenuationDistance,at.x,at.y,at.z,+draw.unlit],16)
      const flags=(draw.premultipliedAlbedo?1:0)|(draw.doubleSided?2:0)|(draw.castShadows?4:0)|(draw.transparent?8:0)
      records.push({mesh:draw.mesh.slot,texture,flags,floats})
    }
    for(const sk of [...this.studioTextures.keys()]){
      if(live.has(sk)&&this.pixels?.[sk])continue
      this.studio.call('studio_custom_texture_drop',+sk.slice(7))
      this.studioTextures.delete(sk)
    }
    const body=new Uint8Array(Math.max(16,records.length*176))
    const view=new DataView(body.buffer)
    records.forEach((r,n)=>{
      const o=n*176
      view.setUint32(o,r.mesh,true);view.setUint32(o+4,r.texture,true);view.setUint32(o+8,r.flags,true)
      body.set(new Uint8Array(r.floats.buffer),o+16)
    })
    this.studio.put(body)
    this.studioSparseCount=records.length
    return this.studio.call('studio_sparse',records.length)>=0
  }
  studioMesh(slot,key){
    const v=this.cpu[key+'v'],i=this.cpu[key+'i']
    const at=this.studio.put(v&&i?concat(v,i):new Uint8Array(0))
    if(this.studio.call('studio_mesh',slot,v&&i?v.length/48:0,v&&i?i.length/4:0)<0)return false
    if(!/^text/.test(key))this.studioSlots.set(slot,key)
    return at>=0
  }
  // Render the pending frame through the Studio guest. Returns false when it
  // cannot, and the forward renderer draws the frame instead.
  studioFrame(){
    try{return this.studioFrameUnchecked()}
    catch(e){
      // A guest call that fails mid-frame leaves the frame to the forward renderer.
      if(this.studioLast!=='error')this.onUncapturedError?.('Studio frame failed: '+(e?.message??e))
      return this.studioMiss('error')
    }
  }
  studioFrameUnchecked(){
    const job=this.job
    this.job=undefined
    if(!job){this.studioFailures=(this.studioFailures??0)+1;this.studioLast='nojob';return false}
    const records=[]
    if(job.retained&&job.count){
      const items=this.records,objects=this.objectsCpu
      if(!items||!objects||job.count>256)return this.studioMiss('records')
      for(let i=0;i<job.count;i++){
        const o=i*68
        records.push({kind:items[o+64],slot:items[o+67]?items[o+67]-1:0xff,shadow:items[o+66],
          packed:objects.subarray(i*160,i*160+160)})
      }
    }
    if(!this.studioSparse())return this.studioMiss('sparse')
    if(!this.studioPlanes(job))return this.studioMiss('planes')
    const packet=job.packet,at=Math.ceil(packet.length/16)*16
    const body=new Uint8Array(at+records.length*176)
    body.set(packet)
    const view=new DataView(body.buffer)
    records.forEach((r,i)=>{
      const o=at+i*176
      view.setUint32(o,r.kind,true);view.setUint32(o+4,r.slot,true);view.setUint32(o+8,r.shadow,true)
      body.set(r.packed,o+16)
    })
    this.studio.put(body)
    const draws=this.studio.call('studio_render',packet.length,job.retained?1:0,at,records.length)
    if(draws<0){this.studioFailures=(this.studioFailures??0)+1;this.studioLast=draws;return false}
    this.studioFrames=(this.studioFrames??0)+1
    this.studioPresent(job.overlays??[])
    return true
  }
  // Count frames the Studio guest could not take, and why, for diagnostics.
  studioMiss(reason){this.studioFailures=(this.studioFailures??0)+1;this.studioLast=reason;return false}
  // World planes are drawn with depth inside the scene, as in the original Silk.
  studioPlanes(job){
    const planes=job.planes??[]
    const head=planes.length*96
    let size=head
    for(const p of planes){const s=this.pixels?.[p.key];if(!s)return false;size+=s.data.length}
    const body=new Uint8Array(Math.max(16,size))
    const view=new DataView(body.buffer)
    let offset=head
    planes.forEach((p,i)=>{
      const s=this.pixels[p.key],m=p.model,o=i*96
      // The primitive plane lies in XZ facing +Y. Turn it into the XY quad.
      const cols=[m.slice(0,4).map(v=>v*2*p.halfWidth),m.slice(8,12),m.slice(4,8).map(v=>-v*2*p.halfHeight),m.slice(12,16)]
      cols.flat().forEach((v,j)=>view.setFloat32(o+j*4,v,true))
      view.setUint32(o+64,s.w,true);view.setUint32(o+68,s.h,true)
      view.setFloat32(o+72,1-(p.opacity??1),true);view.setUint32(o+76,p.doubleSided?0:1,true)
      view.setUint32(o+80,p.slot,true);view.setUint32(o+84,s.generation,true);view.setUint32(o+88,offset,true)
      body.set(s.data,offset);offset+=s.data.length
    })
    this.studio.put(body)
    return this.studio.call('studio_layers',planes.length)>0
  }
  // Copy the Studio frame into the target, then composite overlays as before.
  studioPresent(overlays){
    const source=this.studio.texture()
    if(!source)return
    const enc=this.device.createCommandEncoder()
    const post=enc.beginRenderPass({colorAttachments:[{view:this.target.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]})
    post.setPipeline(this.composite)
    if(!this.identity){this.buffer('identity',64,GPUBufferUsage.UNIFORM);this.write(this.identity,new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]))}
    post.setBindGroup(0,this.bind(this.composite,source,this.sampler,this.identity))
    post.draw(6)
    for(const key of overlays){
      if(!this[key])continue
      post.setBindGroup(0,this.bind(this.composite,this[key],this.sampler,this.identity))
      post.draw(6)
    }
    post.end()
    this.submit(enc)
  }
  output(op,p,n) {
    const bytes=new Uint8Array(this.exports.memory.buffer,p,n)
    if(op>=40&&op<=42){this.sources[op-40]=new TextDecoder().decode(bytes);return}
    if(op===43){
      this.flags=new DataView(bytes.buffer,p+116,4).getUint32(0,true)
      this.write(this.uniforms,bytes)
      // Sparse geometry owns a separate instance-index buffer. It has no
      // cluster mask suffix, so use the linear path only for those draws.
      this.sparseFrame=this.uniforms
      if(this.sparse.length&&new DataView(bytes.buffer,p+124,4).getUint32(0,true)){
        const frame=bytes.slice()
        new DataView(frame.buffer).setUint32(124,0,true)
        this.upload('sparseUniforms',frame,GPUBufferUsage.UNIFORM)
        this.sparseFrame=this.sparseUniforms
      }
      this.currentView=new Float32Array(bytes.buffer,p,56).slice()
      if(this.flags&1)for(let i=0;i<3;i++)this.write(this['matrix'+i],bytes.subarray(896+i*64,960+i*64))
    } else if(op===44){
      if(this.studio)this.objectsCpu=bytes.slice()
      this.upload('packed',bytes,GPUBufferUsage.STORAGE)
    }
    else if(op===45)this.upload('ids',bytes,GPUBufferUsage.STORAGE)
    else if(op===46){
      const groups=new Uint32Array(bytes.buffer,p,n/4)
      if(!this.studio||!this.studioFrame())this.frame(groups)
    }
    else if(op===47&&this.graph) {
      const u=this.currentView
      const matrix=new Float32Array(bytes.buffer,p,16)
      u.set(u.subarray(16,24),48)
      u.set(matrix,16)
      u.set(matrix,32)
      this.write(this.orbUniforms,u)
    } else if(op===48||op===49){
      const k=this.meshKey+(op===48?'v':'i')
      this.upload(k,bytes,op===48?GPUBufferUsage.VERTEX:GPUBufferUsage.INDEX)
      if(op===49)this[k+'Count']=n/4
      // The Studio guest draws custom and text meshes from its own copy.
      this.cpu[k]=bytes.slice()
      if(op===49)this.meshChanged(this.meshKey)
    } else if(op===51)this.records=bytes.slice()
    else if(op===50)this.bounds=new Float32Array(bytes.buffer,p,n/4).slice()
    else if(op===60)this.image=bytes.slice()
    else if(op===61)this.hit=new Uint32Array(bytes.buffer,p,2).slice()
    else if(op===62)this.feature=new TextDecoder().decode(bytes)
    else if(op===63)this.counts=new Uint32Array(bytes.buffer,p,n/4).slice()
    else if(op===64)this.outline=new Float32Array(bytes.buffer,p,n/4).slice()
    else if(op===8){
      const module=this.device.createShaderModule({code:new TextDecoder().decode(bytes)})
      this.graph=this.device.createRenderPipeline({layout:'auto',
        vertex:{module,entryPoint:'vs_main',buffers:[layout]},fragment:{module,entryPoint:'fs_main',targets:[{format:'rgba16float'}]},
        depthStencil:{depthWriteEnabled:true,depthCompare:'less',format:'depth24plus'}})
      this.orbGroup=this.bind(this.graph,this.orbUniforms)
    } else if(op!==47)super.output(op,p,n)
  }
  // Sparse draws can mix uploaded meshes with textured surface materials.
  // Compile the surface variant only when a draw first needs a sampler.
  drawSparse(pass,cascade){
    if(!this.sparse.length)return
    if(this.lastSparse!==this.sparse){
      const packed=new Float32Array(this.sparse.length*40)
      const ids=new Uint32Array(this.sparse.length)
      this.sparse.forEach((draw,i)=>{
        const m=draw.material
        const {baseColor:c,emissive:e,sheenColor:s,attenuationColor:a}=m
        packed.set(draw.modelMat4,i*40)
        packed.set([c.r,c.g,c.b,c.a,e.x,e.y,e.z,m.alphaCutoff,m.metallic,m.roughness,m.clearcoat,m.clearcoatRoughness,
          s.x,s.y,s.z,m.sheenRoughness,m.transmission,m.ior,m.thickness,m.attenuationDistance,a.x,a.y,a.z,+draw.unlit],i*40+16)
        ids[i]=(i|0x80000000)>>>0
      })
      this.upload('sparseObjects',packed,GPUBufferUsage.STORAGE)
      this.upload('sparseIds',ids,GPUBufferUsage.STORAGE)
      this.lastSparse=this.sparse
    }
    let previous,group
    this.sparse.forEach((draw,i)=>{
      const key='mesh'+draw.mesh.slot
      if(!this[key+'v']||(cascade>=0&&!draw.castShadows))return
      const tex=cascade<0&&draw.albedoSurface&&this['surface'+draw.albedoSurface.slot]
      if(tex&&!this.textured){
        const source=this.sources[0]
          .replace('struct V {','@group(0) @binding(6) var baseTex:texture_2d<f32>; @group(0) @binding(7) var baseSampler:sampler; struct V { @location(3) uv:vec2f,')
          .replace('fn vs_main(','fn vs_main(@location(2) uv:vec2f,')
          .replace('return V(scene.vp','return V(uv,scene.vp')
          .replace('let m=objects[in.id];','var m=objects[in.id]; m.color *= textureSample(baseTex,baseSampler,in.uv);')
        const module=this.device.createShaderModule({code:source})
        this.textured=this.device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs_main',buffers:[layout]},
          fragment:{module,entryPoint:'fs_main',targets:[{format:'rgba16float',blend}]},
          depthStencil:{depthWriteEnabled:true,depthCompare:'less',format:'depth24plus'}})
      }
      const pipeline=cascade>=0?this.shadow:tex?this.textured:this.scene
      if(previous!==pipeline||tex){
        previous=pipeline
        group=cascade>=0?this.bind(pipeline,this['matrix'+cascade],this.sparseObjects,this.sparseIds)
          :this.bind(pipeline,this.sparseFrame,this.sparseObjects,this.sparseIds,this.map0,this.map1,this.map2,...(tex?[tex,this.sampler]:[]))
        pass.setPipeline(pipeline)
        pass.setBindGroup(0,group)
      }
      pass.setVertexBuffer(0,this[key+'v'])
      pass.setIndexBuffer(this[key+'i'],'uint32')
      pass.drawIndexed(this[key+'iCount'],1,0,0,i)
    })
  }
  frame(groups){
    if (!this.group&&groups.length) {
      this.group=this.bind(this.scene,this.uniforms,this.packed,this.ids,this.map0,this.map1,this.map2)
      this.shadowGroups=[0,1,2].map(i=>this.bind(this.shadow,this['matrix'+i],this.packed,this.ids))
    }
    const enc=this.device.createCommandEncoder()
    const draw=(color,depth,cascade)=>{
      const pass=enc.beginRenderPass({
        colorAttachments:[{view:color.createView(),loadOp:'clear',storeOp:'store',clearValue:[0.02,0.03,0.055,1]}],
        depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'},
      })
      pass.setPipeline(cascade<0?this.scene:this.shadow)
      if(groups.length)pass.setBindGroup(0,cascade<0?this.group:this.shadowGroups[cascade])
      let current=-1
      for(let i=0;i<groups.length;i+=3){
        const id=groups[i],k=id%32
        if ((id<512?-1:Math.floor((id-512)/32))!==cascade)continue
        const mesh=k<24?0:k-23
        const key='text'+(mesh-1)
        if(mesh&&!this[key+'v'])continue
        if(current!==mesh){
          pass.setVertexBuffer(0,mesh?this[key+'v']:this.vertices)
          pass.setIndexBuffer(mesh?this[key+'i']:this.indices,'uint32')
          current=mesh
        }
        if(mesh)pass.drawIndexed(this[key+'iCount'],groups[i+1],0,0,groups[i+2])
        else pass.drawIndexed(this.slices[k*3+1],groups[i+1],this.slices[k*3],this.slices[k*3+2],groups[i+2])
      }
      if(cascade<0&&this.graph&&(this.flags&128)){
        pass.setPipeline(this.graph)
        pass.setBindGroup(0,this.orbGroup)
        pass.setVertexBuffer(0,this.vertices)
        pass.setIndexBuffer(this.indices,'uint32')
        pass.drawIndexed(this.slices[1],1,this.slices[0],this.slices[2])
      }
      this.drawSparse(pass,cascade)
      pass.end()
    }
    if(this.flags&1)for(let i=0;i<3;i++)draw(this.scratch,this['map'+i],i)
    draw(this.hdr,this.depth,-1)
    const post=enc.beginRenderPass({colorAttachments:[{view:this.target.createView(),loadOp:'clear',storeOp:'store'}]})
    post.setPipeline(this.present)
    post.setBindGroup(0,this.postGroup)
    post.draw(3)
    if(this.layers.length){
      post.setPipeline(this.composite)
      for(let i=0;i<this.layers.length;i++){
        const layer=this.layers[i]
        if(!this[layer.key])continue
        const key='layer'+i
        if(!this[key])this.buffer(key,64,GPUBufferUsage.UNIFORM)
        this.write(this[key],layer.matrix)
        post.setBindGroup(0,this.bind(this.composite,this[layer.key],this.sampler,this[key]))
        post.draw(6)
      }
    }
    post.end()
    this.submit(enc)
  }
  surface(key,w,h,data){
    this.pixels??={}
    this.pixels[key]={w,h,data:data.slice(),generation:(this.pixels[key]?.generation??0)+1}
    if(!this[key]||this[key].width!==w||this[key].height!==h)
      this.tex(key,'rgba8unorm',w,h,GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING)
    this.device.queue.writeTexture({texture:this[key]},data,{bytesPerRow:4*w},[w,h])
  }
}

const concat=(a,b)=>{const out=new Uint8Array(a.length+b.length);out.set(a);out.set(b,a.length);return out}
