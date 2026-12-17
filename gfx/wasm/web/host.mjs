import { heap } from './heap.mjs'
import { mesh, post } from './shaders.mjs'

const encode = s => new TextEncoder().encode(s)
const decode = b => new TextDecoder().decode(b)
const vertexLayout = {
  arrayStride: 48, attributes: [
    {shaderLocation: 0, offset: 0, format: 'float32x3'},
    {shaderLocation: 1, offset: 12, format: 'float32x3'},
    {shaderLocation: 2, offset: 24, format: 'float32x2'},
    {shaderLocation: 3, offset: 32, format: 'float32x4'},
  ],
}

// Synchronous byte spans are always borrowed for the duration of a call.
// Async completions store detached snapshots, never a guest linear-memory view.
export class WebGPUHost {
  constructor(options, kind) {
    this.options = options
    this.kind = kind
    this.meshShader = mesh
    this.allocations = new Map()
    this.table = new Map()
    this.pending = new Set()
    this.gen = this.epoch = this.code = this.idleStatus = 0
    this.stale = null
    this.data = {}
  }
  bindings() { return heap(this) }
  call(name, ...args) { return this.exports[name](...args) }
  invoke(fn, args) { return fn(...args) }
  write(buffer, bytes) {
    const queue = this.device.queue
    this.invoke(function wgpuQueueWriteBuffer(q,b,offset,src,len) {
      q.writeBuffer(b,offset,src)
    }, [queue,buffer,0,bytes,bytes.byteLength])
  }
  input(slot, ptr, len) {
    const buf = this.exports.memory.buffer
    if (slot >= 15) {
      const bytes = this.data[slot-10]
      if (len !== bytes?.length) throw new RangeError('Unexpected transfer length')
      new Uint8Array(buf,ptr,len).set(bytes)
      return
    }
    const value = slot === 0 ? this.code : slot === 1 ? this.gen :
      slot === 2 ? +!!this.lost : slot === 3 ? +(!!this.stale && !this.table.has(this.stale)) :
      slot === 4 ? this.idleStatus : slot === 8 ? Math.min(0,this.code) : this.data[slot]?.length ?? 0
    new DataView(buf).setInt32(ptr,value,true)
  }
  output(op,ptr,len) {
    const view = new Uint8Array(this.exports.memory.buffer,ptr,len)
    try {
      if (op === 1) {
        const [w,h,useCanvas] = new Uint32Array(view.buffer,ptr,3)
        this.canvas = useCanvas && (this.options.canvas ?? globalThis.document?.getElementById('gfx-'+this.kind+'-canvas'))
        this.start(w,h)
      } else if (op === 2) {
        this.resize(...new Uint32Array(view.buffer,ptr,2))
      } else if (op === 3) {
        this.release()
        this.stale = null
        this.data = {}
      } else if (op === 4) {
        const bad = this.device.createBuffer({size:16,usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.STORAGE})
        bad.destroy()
        // Chromium reports an uncaptured error only after a queue round trip.
        this.device.queue.onSubmittedWorkDone().catch(()=>{})
      } else if (op === 5) {
        this.stale = this.target
        this.lost = true
        this.release()
      } else if (op === 6) {
        this.start(this.width,this.height)
      } else if (op === 7) this.data[5] = view.slice()
      else if (op === 8) {
        this.graph = this.pipeline(decode(view),'fs_main')
        this.data[7] = view.slice()
      } else if (op === 9) {
        this.code = 1
        delete this.data[6]
      } else if (op === 12) this.slices = new Uint32Array(view.buffer,ptr,len/4).slice()
      else if (op >= 10 && op <= 14) {
        const key = ({10:'vertices',11:'indices',13:'textVertices',14:'textIndices'})[op]
        if (this[key]?.size !== len) this.buffer(key,len,op===10||op===13 ? GPUBufferUsage.VERTEX : GPUBufferUsage.INDEX)
        this.write(this[key],view)
        if (op===14) this.textCount = len/4
      } else if (op === 20) {
        const values = new Float32Array(view.buffer,ptr,8).slice()
        if (this.kind === 'core') values[6] = 1
        if (!values[1]) values[1] = 1
        this.flags = values[0]
        if (this.kind!=='core' || !this.coreInitialized) this.write(this.settings,values)
        this.coreInitialized = true
      } else if (op === 21) {
        this.write(this.draws,view)
        this.kinds = Array.from({length:len/256},(_,i)=>new DataView(view.buffer,ptr+i*256+248,4).getFloat32(0,true))
      } else if (op===22 || op===23) this.render(op===23)
      else if (this.fixtureCommand) this.fixtureCommand(op,view)
      else throw new Error('Unsupported gfx op '+op)
    } catch (e) { this.error(e) }
  }
  error(e) {
    this.code = -1
    this.data[5] = encode(e.message ?? String(e))
    this.options.onError?.(e)
  }
  wait(promise,done) {
    const epoch = this.epoch
    const task = promise.then(v=>{if (epoch===this.epoch) done(v)}).catch(e=>{
      if (epoch===this.epoch) this.error(e)
    }).finally(()=>{
      this.pending.delete(task)
      if (epoch===this.epoch) this.onWake?.()
    })
    this.pending.add(task)
  }
  async drain() { await Promise.allSettled([...this.pending]) }
  release() {
    this.epoch++
    this.context?.unconfigure()
    for (const [resource,key] of this.table) {
      resource.destroy()
      this[key] = null
    }
    this.table.clear()
    this.device?.destroy()
    this.coreInitialized = false
    this.device = this.graph = this.scene = this.present = this.group = this.postGroup = null
    this.lighting = this.shadowPass = this.grid = this.context = this.layout = this.bindLayout = null
  }
  assertClean() {
    if (this.pending.size || this.table.size || this.allocations.size || this.device)
      throw new Error(`gfx leak: ${this.table.size} resources, ${this.pending.size} callbacks, ${this.allocations.size} allocations`)
  }
  start(width,height) {
    const gpu = this.options.gpu ?? globalThis.navigator?.gpu
    const epoch = ++this.epoch
    this.code = 0
    this.wait((async()=>{
      if (!gpu) throw new Error('WebGPU unavailable')
      const a = await gpu.requestAdapter()
      if (!a) throw new Error('No WebGPU adapter')
      const device = await a.requestDevice()
      if (epoch!==this.epoch) { device.destroy(); return }
      this.device = device
      device.addEventListener('uncapturederror',ev=>{
        ev.preventDefault?.()
        if (epoch===this.epoch) {
          this.data[5] = encode(ev.error.message)
          if (this.options.onError) this.options.onError(ev.error)
          else console.error(ev.error.message)
        }
      })
      device.lost.then(info=>{
        if (this.epoch!==epoch) return
        this.stale=this.target
        this.lost=true
        this.release()
        this.error(new Error('WebGPU device lost: '+info.message))
        this.onWake?.()
      })
      device.pushErrorScope('validation')
      if (this.canvas) {
        this.context = this.canvas.getContext('webgpu')
        if (!this.context) throw new Error('Canvas has no WebGPU context')
      }
      this.bindLayout = device.createBindGroupLayout({entries:[{binding:0,visibility:3,buffer:{hasDynamicOffset:true}}]})
      this.layout = device.createPipelineLayout({bindGroupLayouts:[this.bindLayout]})
      this.scene = this.pipeline(mesh,this.kind==='core'?'core':'fs_main')
      const module = device.createShaderModule({code:post})
      this.present = device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs'},
        fragment:{module,entryPoint:'fs',targets:[{format:'rgba8unorm'}]}})
      this.buffer('draws',64*256,GPUBufferUsage.UNIFORM|GPUBufferUsage.STORAGE)
      if (this.kind!=='core') {
        this.shadowPass = device.createRenderPipeline({
          layout:this.layout, vertex:{module:device.createShaderModule({code:mesh}),entryPoint:'shadow',buffers:[vertexLayout]},
          depthStencil:{depthWriteEnabled:true,depthCompare:'less',format:'depth24plus',depthBias:1,depthBiasSlopeScale:2},
        })
        this.keep('shadowDepth',device.createTexture({size:[1024,1024],format:'depth24plus',
          usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING}))
        this.lighting = device.createBindGroup({layout:this.scene.getBindGroupLayout(1),entries:[
          {binding:0,resource:this.shadowDepth.createView()},
          {binding:1,resource:device.createSampler({compare:'less-equal',minFilter:'linear',magFilter:'linear'})},
          {binding:2,resource:{buffer:this.draws}},
        ]})
      }
      this.buffer('settings',32,GPUBufferUsage.UNIFORM)
      this.group = device.createBindGroup({layout:this.bindLayout,entries:[{binding:0,resource:{buffer:this.draws,size:256}}]})
      this.resize(width,height)
      const error = await device.popErrorScope()
      if (error) throw new Error(error.message)
    })(),()=>{this.code=1; this.gen++; this.lost=false; this.idleStatus=1})
  }
  pipeline(code,entryPoint) {
    const module = this.device.createShaderModule({code})
    let layout = this.layout
    if (code===mesh && entryPoint==='fs_main') {
      const lights = this.device.createBindGroupLayout({entries:[
        {binding:0,visibility:2,texture:{sampleType:'depth'}},
        {binding:1,visibility:2,sampler:{type:'comparison'}},
        {binding:2,visibility:2,buffer:{type:'read-only-storage'}},
      ]})
      layout = this.device.createPipelineLayout({bindGroupLayouts:[this.bindLayout,lights]})
    }
    return this.device.createRenderPipeline({
      layout,
      vertex:{module,entryPoint:'vs_main',buffers:[vertexLayout]},
      fragment:{module,entryPoint,targets:[{format:'rgba16float'}]},
      depthStencil:{depthWriteEnabled:true,depthCompare:'less',format:'depth24plus'},
    })
  }
  keep(key,v) {
    if (this[key]) { this.table.delete(this[key]); this[key].destroy() }
    this[key] = v
    this.table.set(v,key)
  }
  buffer(key,size,usage) {
    this.keep(key,this.device.createBuffer({label:key,size,usage:usage|GPUBufferUsage.COPY_DST}))
  }
  resize(w,h) {
    if (Math.max(w,h)>this.device.limits.maxTextureDimension2D) throw new Error('Resolution exceeds WebGPU limits')
    this.width=w
    this.height=h
    const u = GPUTextureUsage
    if (this.context) {
      this.canvas.width=w
      this.canvas.height=h
      this.context.configure({device:this.device,format:'rgba8unorm',usage:u.RENDER_ATTACHMENT|u.COPY_DST,alphaMode:'premultiplied'})
    }
    const tex = (key,format,usage)=>this.keep(key,this.device.createTexture({
      size:[w,h],format,usage:u.RENDER_ATTACHMENT|usage,
    }))
    tex('hdr','rgba16float',u.TEXTURE_BINDING)
    tex('depth','depth24plus',u.TEXTURE_BINDING)
    tex('target','rgba8unorm',u.COPY_SRC)
    this.postGroup = this.device.createBindGroup({layout:this.present.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:this.settings}}, {binding:1,resource:this.hdr.createView()}, {binding:2,resource:this.depth.createView()},
    ]})
  }
  draw(pass,shadow) {
    for (let i=0;i<this.kinds.length;i++) {
      const k = this.kinds[i]
      const text = k===6
      const slot = k===7 ? 0 : k*12
      if (shadow && (k===2 || k===7 || (this.lightStart && i>=this.lightStart))) continue
      const pipeline = shadow ? this.shadowPass : k===7 && this.graph ? this.graph : this.scene
      pass.setPipeline(pipeline)
      if (this.lighting && pipeline===this.scene) pass.setBindGroup(1,this.lighting)
      pass.setBindGroup(0,this.group,[i*256])
      pass.setVertexBuffer(0,text?this.textVertices:this.vertices)
      pass.setIndexBuffer(text?this.textIndices:this.indices,'uint32')
      if (text) pass.drawIndexed(this.textCount)
      else pass.drawIndexed(this.slices[slot+1],1,this.slices[slot],this.slices[slot+2])
    }
  }
  render(readback) {
    const enc = this.device.createCommandEncoder()
    this.lightStart = this.kind==='showcase' && (this.flags&2) ? this.kinds.length-24 : 0
    if (this.flags&1) {
      const shadow = enc.beginRenderPass({colorAttachments:[],depthStencilAttachment:{
        view:this.shadowDepth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store',
      }})
      this.draw(shadow,true)
      shadow.end()
    }
    const pass = enc.beginRenderPass({
      colorAttachments:[{view:this.hdr.createView(),loadOp:'clear',storeOp:'store',clearValue:[0.04,0.06,0.12,1]}],
      depthStencilAttachment:{view:this.depth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'},
    })
    this.draw(pass,false)
    pass.end()
    const out = enc.beginRenderPass({colorAttachments:[{view:this.target.createView(),loadOp:'clear',storeOp:'store'}]})
    out.setPipeline(this.present)
    out.setBindGroup(0,this.postGroup)
    out.draw(3)
    out.end()
    this.submit(enc)
    if (readback) {
      this.code=0
      this.wait(this.readPixels(),v=>{ this.data[6]=v; this.code=2 })
    }
  }
  submit(enc) {
    if (this.context) enc.copyTextureToTexture({texture:this.target},{texture:this.context.getCurrentTexture()},[this.width,this.height])
    this.invoke(function wgpuQueueSubmit(queue,cmd) { queue.submit([cmd]) },[this.device.queue,enc.finish()])
    if (this.kind==='smoke') {
      const n = this.submission = (this.submission||0)+1
      this.idleStatus=0
      this.wait(this.device.queue.onSubmittedWorkDone(),()=>{if(n===this.submission)this.idleStatus=1})
    }
  }
  async readPixels(texture=this.target,w=this.width,h=this.height,bpp=4) {
    const stride = Math.ceil(w*bpp/256)*256
    const buffer = this.device.createBuffer({size:stride*h,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
    try {
      const enc = this.device.createCommandEncoder()
      enc.copyTextureToBuffer({texture},{buffer,bytesPerRow:stride},[w,h])
      this.device.queue.submit([enc.finish()])
      await buffer.mapAsync(GPUMapMode.READ)
      const src = new Uint8Array(buffer.getMappedRange())
      const result = new Uint8Array(w*h*bpp)
      for(let y=0;y<h;y++) result.set(src.subarray(y*stride,y*stride+w*bpp),y*w*bpp)
      return result
    } finally { buffer.destroy() }
  }
}
