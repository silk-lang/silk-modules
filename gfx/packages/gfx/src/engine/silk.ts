// Adapt the Silk reactor to the public engine interface while retaining the
// generated binding for clients supplying older the original Silk binaries explicitly.
import {SilkUi} from './silkUi.ts'
import { EngineHost } from '../assets/engine.mjs'
import * as Api from '../generated/index.ts'
import type { InstantiateOptions } from '../generated/_core.ts'
import * as Packet from '../core/FramePacket.ts'
import * as M from '../core/Mat4.ts'
import type { GeometryKind } from '../core/Geometry.ts'
import type { Mood } from '../core/PostFx.ts'

const invalid = (detail:string):never => { throw new Api.InvalidScenePacketError({detail}) }
const mat = (values:readonly number[]) => M.fromArray(values) ?? invalid('Invalid model matrix')
const encode = (s:string) => new TextEncoder().encode(s)
const decode = (b:Uint8Array) => new TextDecoder().decode(b)
type Handle=Api.SurfaceHandle
interface Surface {
  id:Handle
  width:number
  height:number
  scale:number
  key:string
  markup?:Uint8Array
  mode?:Api.SvgSecurityMode
  ui?:SilkUi
  time?:number
  pixels:Uint8Array
  edges:Set<number>
}
function validateSize(w:number,h:number){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096)invalid('Invalid surface extent')
}

class Scene implements Omit<Api.GfxScene,'_cell'> {
  private token:number
  private compiler=0
  private fontCount=0
  private textMask=0
  private surfaces=new Map<number,Surface>()
  private meshes=new Map<number,Handle>()
  private serial=0
  private overlays:readonly Handle[]=[]
  private planes:readonly Api.WorldPlaneConfig[]=[]
  private root:Handle|undefined
  private assets=new Map<string,{data:Uint8Array,mime:Uint8Array}>()
  constructor(private mod:Module,private id:bigint,w:number,h:number) {
    this.token=mod.call('scene_create',w,h)
    if(!this.token)invalid('Invalid dimensions or scene already open')
  }
  private get host(){return this.mod.silkHost}
  private run(name:string,...args:number[]){
    if(!this.token)throw new Api.DisposedHandleError(name)
    return this.mod.call(name,this.token,...args)
  }
  slab(n:number){
    const p=this.run('slab',Math.max(1,n))
    if(!p)throw new Api.OutOfMemoryErrorError()
    return new Uint8Array(this.mod.memory.buffer,p,n)
  }
  private put(bytes:Uint8Array){
    const view=this.slab(bytes.length)
    if(view.buffer!==bytes.buffer||view.byteOffset!==bytes.byteOffset)view.set(bytes)
    return view
  }
  engineId(){return this.id}
  poll(){const result=this.run('poll');if(result<0)invalid('WebGPU initialization failed');return result}
  resize(w:number,h:number){if(this.run('resize',w,h)<1)invalid('Resize failed')}
  loadFont(bytes:Uint8Array){
    this.put(bytes)
    if(this.run('font',bytes.length)<1)throw new Api.FontInvalidError({detail:'Invalid font'})
    this.fontCount++
    if(this.mod.exports.silk_register_font){
      this.put(bytes)
      const id=this.run('register_font',bytes.length)
      if(id===-3)throw new Api.OutOfMemoryErrorError()
      if(id<1)throw new Api.FontInvalidError({detail:'invalid font binary'})
    }
  }
  private textMesh(key:string,slot:number,text:string,weight:number,depth:number,bevel:number,segments:number,scale:number){
    if(!this.fontCount)throw new Api.FontNotLoadedError({slot})
    const bytes=encode(text)
    this.put(bytes)
    this.host.meshKey=key
    const triangleCount=this.run('text',bytes.length,weight,depth,bevel,segments,scale)
    if(triangleCount<=0)throw new Api.FontExtrudeFailedError({slot,text})
    const b=this.host.bounds
    return {triangleCount,minX:b[0]!,minY:b[1]!,minZ:b[2]!,maxX:b[3]!,maxY:b[4]!,maxZ:b[5]!}
  }
  setText(slot:number,text:string,o:Api.TextExtrudeOptions){
    if(slot>=8)invalid('Invalid text slot')
    const metrics=this.textMesh('text'+slot,slot,text,o.weight,o.depth,o.bevel,2,1)
    this.textMask |= 1<<slot
    return metrics
  }
  clearText(slot:number){
    if(slot>=8)invalid('Invalid text slot')
    this.textMask &= ~(1<<slot)
    this.host.drop('text'+slot+'v')
    this.host.drop('text'+slot+'i')
  }
  startShaderGraph(spec:Uint8Array){
    if(spec.length<80)invalid('Truncated graph')
    const view=new DataView(spec.buffer,spec.byteOffset,spec.byteLength)
    if(view.getUint32(0,true)!==Packet.SHADER_GRAPH_MAGIC||view.getUint32(76,true)!==spec.length-80)invalid('Invalid graph header')
    if(spec.length>80){
      const custom=this.put(spec.subarray(80))
      this.host.output(8,custom.byteOffset,custom.length)
    }else if(this.run('graph',view.getFloat32(4,true),view.getFloat32(8,true),view.getUint32(12,true))<0){
      throw new Api.ShaderCompileFailedError({stage:'wgsl'})
    }
    return ++this.compiler
  }
  pollShaderGraph(id:number){return id===this.compiler?1:2}
  private render(packet:Uint8Array,n:number,retained:boolean){
    if(this.planes.length||this.overlays.length||this.root){
      // Animated surfaces rasterize through the slab, which may hold the packet.
      if(packet.buffer===this.mod.memory.buffer)packet=packet.slice()
      this.updateLayers(packet)
    }
    // The Studio path of the host renders this packet itself.
    this.host.job={packet:packet.slice(),retained,count:n,textMask:this.textMask,
      planes:this.planes.map(p=>({key:this.surface(p.surface).key,slot:p.surface.slot,model:mat(p.modelMat4),
        halfWidth:p.halfWidth,halfHeight:p.halfHeight,opacity:p.opacity,doubleSided:p.doubleSided})),
      overlays:(this.root?[this.root,...this.overlays]:this.overlays).map(id=>this.surface(id).key)}
    this.put(packet)
    const result=this.run('render',packet.length,n,+retained,this.textMask)
    if(result===-2)throw new Api.OutOfMemoryErrorError()
    if(result<0)invalid('Malformed SK3D frame or instance count')
  }
  renderPacket(packet:Uint8Array){this.render(packet,0,false)}
  renderInstances(packet:Uint8Array,count:number){this.render(packet,count,true)}
  reserveInstances(n:number){
    const ptr=this.run('reserve',n)
    if(n&&!ptr)throw new Api.OutOfMemoryErrorError()
    return ptr
  }
  instanceTransforms(){return this.run('transforms')}
  composeInstances(n:number){if(this.run('compose',n)<0)invalid('Count exceeds reserved instances')}
  setInstance(index:number,geometry:Api.GeometryKind,slot:number|undefined,unlit:boolean,m:Api.PhysicalMaterial){
    const kind=['Sphere','Box','Plane','Torus','Cylinder','Cone','Text3d'].indexOf(geometry)
    const p=this.run('material',index,kind,slot??0xffffffff)
    if(!p)invalid('Invalid retained instance or text slot')
    const {baseColor:c,emissive:e,sheenColor:s,attenuationColor:a}=m
    new Float32Array(this.mod.memory.buffer,p,24).set([c.r,c.g,c.b,c.a,e.x,e.y,e.z,m.alphaCutoff,
      m.metallic,m.roughness,m.clearcoat,m.clearcoatRoughness,s.x,s.y,s.z,m.sheenRoughness,
      m.transmission,m.ior,m.thickness,m.attenuationDistance,a.x,a.y,a.z,+unlit])
  }
  renderFrame(f:Api.TypedSceneFrame){
    const camera=f.camera
    const packet=Packet.encode({...f,camera,aspect:camera.aspect,mood:f.mood.toLowerCase() as Mood,
      canonicalCamera:{...camera,viewProj:mat(camera.viewProj),invViewProj:mat(camera.invViewProj)},
      prismOrb:{...f.prismOrb,modelMat4:mat(f.prismOrb.modelMat4)},
      meshes:f.meshes.map(m=>({...m,geometry:m.geometry.toLowerCase() as GeometryKind,modelMat4:mat(m.modelMat4)}))})
    if(!(packet instanceof Uint8Array))throw packet
    this.renderPacket(packet)
  }
  private full(feature:string){
    if(!this.mod.exports.silk_surface_svg)throw new Api.UnsupportedProfileError({feature,requiredProfile:'full'})
  }
  private handle():Handle{
    return {engineId:this.id,slot:++this.serial,generation:1,deviceGeneration:BigInt(this.host.gen)}
  }
  private same(id:Handle,ref:Handle|undefined){
    return !!ref&&id.engineId===this.id&&id.generation===ref.generation&&id.deviceGeneration===ref.deviceGeneration
  }
  private surface(id:Handle):Surface{
    const s=this.surfaces.get(id.slot)
    if(!s||!this.same(id,s.id))throw new Api.InvalidSurfaceHandleError({detail:'Unknown or stale handle'})
    return s
  }
  registerFont(bytes:Uint8Array){this.full('registerFont');this.loadFont(bytes);return this.fontCount}
  private svg(markup:Uint8Array,mode:Api.SvgSecurityMode,w:number,h:number,time:number,op:number,x=0,y=0,o?:Api.SvgExtrudeOptions){
    let data=markup
    if(mode.startsWith('HostAssets')&&this.assets.size){
      const parts:Uint8Array[]=[markup]
      for(const [key,a] of this.assets){
        const url=encode(key)
        const sizes=new Uint32Array([url.length,a.mime.length,a.data.length])
        parts.push(new Uint8Array(sizes.buffer),url,a.mime,a.data)
      }
      data=new Uint8Array(parts.reduce((n,v)=>n+v.length,0))
      let offset=0
      for(const part of parts){data.set(part,offset);offset+=part.length}
    }
    this.put(data)
    return this.run('surface_svg',data.length,w,h,mode.endsWith('Animated')?time:0,markup.length,op,x,y,
      o?.depth??0,o?.bevelSize??0,o?.bevelSegments??0,o?.scale??1,o?.fallbackPlane?1:0)
  }
  private raster(s:Surface,wire?:Uint8Array){
    // Extents are physical pixels. The scale only sets the UI layout viewport.
    const w=s.width,h=s.height
    validateSize(w,h)
    const source=s.ui?.frame(w/s.scale,h/s.scale,w,h,wire)??s.markup
    if(source?.length && (!s.ui||s.ui.hits.length)){
      if(this.svg(source,s.mode??'SecureStatic',w,h,s.time??0,0)<0)throw new Api.InvalidSvgError({detail:'Invalid SVG'})
      s.pixels=this.host.image
    }else s.pixels=new Uint8Array(w*h*4)
    this.host.surface(s.key,w,h,s.pixels)
  }
  private makeSurface(w:number,h:number,markup?:Uint8Array,mode:Api.SvgSecurityMode='SecureStatic'){
    validateSize(w,h)
    const id=this.handle()
    const s:Surface={id,key:'surface'+id.slot,width:w,height:h,scale:1,edges:new Set(),pixels:new Uint8Array(),...(markup?{markup:markup.slice(),mode}:{ui:this.uiGuest()})}
    this.raster(s)
    this.surfaces.set(id.slot,s)
    return id
  }
  private uiGuest(){
    const ui=new SilkUi(this.mod.ui!)
    if(this.mod.exports.silk_measure_text)ui.measure=(text,family,size,weight,maxWidth)=>{
      if(!this.token||!this.fontCount||!text)return undefined
      const body=encode(text),face=encode(family),bytes=new Uint8Array(body.length+face.length)
      bytes.set(body);bytes.set(face,body.length)
      this.put(bytes)
      const width=this.run('measure_text',body.length,face.length,size,weight,maxWidth)
      return width>=0?{width,lines:Math.max(1,this.host.counts[1]!)}:undefined
    }
    if(this.mod.exports.silk_font_metrics)ui.face=(family,size,weight)=>{
      if(!this.token||!this.fontCount)return undefined
      const face=encode(family)
      this.put(face)
      if(this.run('font_metrics',face.length,size,weight)<1)return undefined
      const v=this.host.outline
      return {ascent:v[0]!,descent:v[1]!,lineGap:v[2]!,capHeight:v[3]!,xHeight:v[4]!}
    }
    ui.fonts=()=>this.fontCount
    if(this.mod.exports.silk_text_path)ui.textPath=(text,family,size,weight,width,rtl)=>{
      if(!this.token||!this.fontCount)return undefined
      const body=encode(text),face=encode(family),bytes=new Uint8Array(body.length+face.length)
      bytes.set(body);bytes.set(face,body.length)
      this.put(bytes)
      const n=this.run('text_path',body.length,face.length,size,weight,width,rtl?1:0)
      if(n<0)return undefined
      const v=this.host.outline,f=(x:number)=>Math.round(x*100)/100
      let d=''
      for(let i=0;i<n;i++){
        const k=v[i*7]!,a=i*7
        if(k===0)d+=`M${f(v[a+1]!)} ${f(v[a+2]!)}`
        else if(k===1)d+=`L${f(v[a+1]!)} ${f(v[a+2]!)}`
        else if(k===2)d+=`Q${f(v[a+3]!)} ${f(v[a+4]!)} ${f(v[a+1]!)} ${f(v[a+2]!)}`
        else if(k===3)d+=`C${f(v[a+3]!)} ${f(v[a+4]!)} ${f(v[a+5]!)} ${f(v[a+6]!)} ${f(v[a+1]!)} ${f(v[a+2]!)}`
        else if(k===5)d+='Z'
      }
      return d
    }
    return ui
  }
  createUiSurface(w:number,h:number){this.full('createUiSurface');return this.makeSurface(w,h)}
  createSvgSurface(bytes:Uint8Array,w:number,h:number){this.full('createSvgSurface');return this.makeSurface(w,h,bytes)}
  createSvgSurfaceWithMode(bytes:Uint8Array,mode:Api.SvgSecurityMode,w:number,h:number){
    this.full('createSvgSurfaceWithMode')
    return this.makeSurface(w,h,bytes,mode)
  }
  resizeSurface(id:Handle,width:number,height:number){
    this.full('resizeSurface')
    const s={...this.surface(id),width,height}
    this.raster(s)
    this.surfaces.set(id.slot,s)
  }
  setSurfaceScale(id:Handle,scale:number){
    this.full('setSurfaceScale')
    const s={...this.surface(id),scale}
    this.raster(s)
    this.surfaces.set(id.slot,s)
  }
  destroySurface(id:Handle){
    this.full('destroySurface')
    this.host.drop(this.surface(id).key)
    this.surfaces.delete(id.slot)
    for(const s of this.surfaces.values())s.edges.delete(id.slot)
    this.overlays=this.overlays.filter(v=>v.slot!==id.slot)
    this.planes=this.planes.filter(p=>p.surface.slot!==id.slot)
    if(this.root?.slot===id.slot)this.root=undefined
    this.host.layers=[]
  }
  connectSurfaces(a:Handle,b:Handle){
    this.full('connectSurfaces')
    const s=this.surface(a)
    const queue=[this.surface(b)]
    const seen=new Set<number>()
    while(queue.length){
      const next=queue.pop()!
      if(next===s)throw new Api.SurfaceCycleError({detail:'Dependency would form a surface cycle'})
      if(!seen.has(next.id.slot)){
        seen.add(next.id.slot)
        for(const target of next.edges)queue.push(this.surfaces.get(target)!)
      }
    }
    s.edges.add(b.slot)
  }
  disconnectSurfaces(a:Handle,b:Handle){
    this.full('disconnectSurfaces');this.surface(b);this.surface(a).edges.delete(b.slot)
  }
  setOverlaySurfaces(ids:readonly Handle[]){
    if(ids.length)this.full('setOverlaySurfaces')
    ids.forEach(h=>this.surface(h))
    this.overlays=ids.slice()
    this.host.layers=[]
  }
  setMode2Root(root:Handle|undefined,canvasId:number){
    if(root){this.full('setMode2Root');this.surface(root)}
    this.root=root
    this.host.layers=[]
  }
  setWorldPlanes(planes:readonly Api.WorldPlaneConfig[]){
    if(planes.length)this.full('setWorldPlanes')
    for(const plane of planes){
      this.surface(plane.surface)
      mat(plane.modelMat4)
      if(!(plane.halfWidth>0&&plane.halfHeight>0))invalid('Invalid plane bounds')
    }
    this.planes=planes.slice()
    this.host.layers=[]
  }
  private updateLayers(packet:Uint8Array){
    if(packet.byteLength<352)invalid('Truncated view')
    const time=new DataView(packet.buffer,packet.byteOffset,packet.length).getFloat32(40,true)
    for(const s of this.surfaces.values())if(s.mode?.endsWith('Animated')&&time!==s.time){s.time=time;this.raster(s)}
    const vp=mat(Array.from(new Float32Array(packet.slice(112,176).buffer)))
    this.host.layers=this.planes.map(p=>{
      const matrix=new Float32Array(M.multiplyDirect(vp,mat(p.modelMat4)))
      for(let j=0;j<4;j++){matrix[j]=matrix[j]!*p.halfWidth;matrix[4+j]=matrix[4+j]!*p.halfHeight}
      return {key:this.surface(p.surface).key,matrix}
    })
    for(const id of this.root?[this.root,...this.overlays]:this.overlays)
      this.host.layers.push({key:this.surface(id).key,matrix:new Float32Array(M.identity)})
  }
  raycastWorldPlanes(origin:Api.Vec3,dir:Api.Vec3):Api.PlaneRaycastHit{
    this.full('raycastWorldPlanes')
    let best:Api.PlaneRaycastHit|undefined
    for(const plane of this.planes){
      const inv=M.inverse(mat(plane.modelMat4))
      if(!inv)continue
      const o=M.transformPoint(inv,origin),d=M.transformDirection(inv,dir)
      if(Math.abs(d.z)<1e-8||(!plane.doubleSided&&d.z>=0))continue
      const t=-o.z/d.z
      if(t<0||(best&&t>=best.distance))continue
      const u=0.5+(o.x+t*d.x)/(2*plane.halfWidth),v=0.5-(o.y+t*d.y)/(2*plane.halfHeight)
      if(u>=0&&u<=1&&v>=0&&v<=1)best={hit:true,surface:plane.surface,u,v,distance:t}
    }
    return best??{hit:false,surface:{engineId:this.id,slot:0,generation:0,deviceGeneration:0n},u:0,v:0,distance:0}
  }
  svgHitTest(id:Handle,x:number,y:number){
    this.full('svgHitTest')
    const s=this.surface(id)
    if(!s.markup)throw new Api.InvalidSvgError({detail:'Not an SVG surface'})
    const hit=this.svg(s.markup,s.mode??'SecureStatic',s.width,s.height,s.time??0,1,x,y)>0
    const host=hit?this.host.hit[1]!:0
    return {hit,documentId:id.slot,nodeId:hit?this.host.hit[0]!:0,hasHost:!!host,hostDocumentId:host?id.slot:0,hostNodeId:host}
  }
  private refreshAssets(){
    for(const s of this.surfaces.values())if(s.mode?.startsWith('HostAssets'))this.raster(s)
  }
  registerSvgAsset(url:Uint8Array,bytes:Uint8Array,mime:Uint8Array){
    this.full('registerSvgAsset');this.assets.set(decode(url),{data:bytes.slice(),mime:mime.slice()});this.refreshAssets()
  }
  removeSvgAsset(url:Uint8Array){this.full('removeSvgAsset');this.assets.delete(decode(url));this.refreshAssets()}
  private ui(id:Handle){
    const ui=this.surface(id).ui
    if(!ui)throw new Api.InvalidSurfaceHandleError({detail:'Not a UI surface'})
    return ui
  }
  uiFocusSurface(id:Handle){this.full('uiFocusSurface');this.ui(id)}
  uiApplyMutations(id:Handle,wire:Uint8Array){
    this.full('uiApplyMutations');this.ui(id);this.raster(this.surface(id),wire)
  }
  uiHitSnapshot(id:Handle,time:number){this.full('uiHitSnapshot');return this.ui(id).snapshot()}
  uiHitTest(id:Handle,x:number,y:number,time:number){this.full('uiHitTest');return this.ui(id).hit(x,y)}
  createCustomMesh(v:Uint8Array,i:Uint8Array){
    if(!v.length||!i.length||v.length%48||i.length%12)invalid('Invalid triangle mesh buffers')
    const indices=new DataView(i.buffer,i.byteOffset,i.byteLength)
    for(let n=0;n<i.length;n+=4)if(indices.getUint32(n,true)>=v.length/48)invalid('Index out of range')
    const id=this.handle(),k='mesh'+id.slot
    this.host.upload(k+'v',v,GPUBufferUsage.VERTEX)
    this.host.upload(k+'i',i,GPUBufferUsage.INDEX)
    // The Studio guest keeps its own copy, uploaded on first use.
    this.host.cpu[k+'v']=v.slice();this.host.cpu[k+'i']=i.slice()
    this.meshes.set(id.slot,id)
    return id
  }
  destroyCustomMesh(id:Handle){
    if(!this.same(id,this.meshes.get(id.slot)))invalid('Unknown mesh')
    this.host.drop('mesh'+id.slot+'v');this.host.drop('mesh'+id.slot+'i')
    this.meshes.delete(id.slot)
  }
  setSparseDraws(draws:readonly Api.SparseMeshDraw[]){
    for(const draw of draws){
      if(draw.albedoSurface){this.full('setSparseDraws');this.surface(draw.albedoSurface)}
      if(!this.same(draw.mesh,this.meshes.get(draw.mesh.slot)))invalid('Unknown mesh')
    }
    this.host.sparse=draws.slice()
  }
  extrudeShapedText(text:string,o:Api.ShapedTextExtrudeOptions){
    this.full('extrudeShapedText')
    const body=encode(text),family=encode(o.family),axes=o.variations
    const bytes=new Uint8Array(body.length+family.length+axes.length*8)
    bytes.set(body);bytes.set(family,body.length)
    const view=new DataView(bytes.buffer)
    axes.forEach((axis,i)=>{
      const tag=axis.tag
      if(tag.length!==4||[...tag].some(c=>c.charCodeAt(0)<0x20||c.charCodeAt(0)>0x7e))invalid('font axis tag must be 4 ASCII bytes')
      const at=body.length+family.length+i*8
      view.setUint32(at,(tag.charCodeAt(0)<<24|tag.charCodeAt(1)<<16|tag.charCodeAt(2)<<8|tag.charCodeAt(3))>>>0,true)
      view.setFloat32(at+4,axis.value,true)
    })
    const mesh=this.handle()
    this.put(bytes)
    this.host.meshKey='mesh'+mesh.slot
    const triangleCount=this.run('shaped_text',body.length,family.length,axes.length,o.fontSizePx,o.maxWidthPx,
      o.rtl?1:0,o.weight,o.depth,o.bevelSize,o.bevelSegments,o.scale)
    if(triangleCount===-3)throw new Api.OutOfMemoryErrorError()
    if(triangleCount===-4)invalid('extrudeShapedText')
    if(triangleCount===-5)throw new Api.FontNotLoadedError({slot:undefined})
    if(triangleCount===-6)throw new Api.FontInvalidError({detail:'invalid font binary'})
    if(triangleCount<1)throw new Api.FontExtrudeFailedError({slot:0,text:undefined,detail:'failed to shape or extrude text'})
    this.meshes.set(mesh.slot,mesh)
    const b=this.host.bounds,c=this.host.counts
    return {mesh,triangleCount,minX:b[0]!,minY:b[1]!,minZ:b[2]!,maxX:b[3]!,maxY:b[4]!,maxZ:b[5]!,
      glyphCount:c[0]!,lineCount:c[1]!,nonOutlineGlyphCount:c[2]!}
  }
  extrudeUiSurface(id:Handle,options:Api.UiSurfaceExtrudeOptions):Api.ShapedTextMeshResult{
    this.full('extrudeUiSurface');this.surface(id)
    const ui=this.ui(id)
    if(!this.mod.exports.silk_ui_text||!ui.runs.length)
      return this.extrudeShapedText(ui.caption(),{...options,family:'',weight:400,fontSizePx:16,maxWidthPx:0,rtl:false,variations:[]})
    if(!this.fontCount)throw new Api.FontNotLoadedError({slot:undefined})
    // Every text node keeps its laid out box: runs wrap at the box width.
    const parts:Uint8Array[]=[]
    for(const run of ui.runs){
      const text=encode(run.text),family=encode(run.family),head=new DataView(new ArrayBuffer(32))
      ;[run.x,run.y,run.width,run.size,run.weight].forEach((v,i)=>head.setFloat32(i*4,v,true))
      head.setUint32(20,text.length,true);head.setUint32(24,family.length,true);head.setUint32(28,run.rtl?1:0,true)
      parts.push(new Uint8Array(head.buffer),text,family)
    }
    const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.length,0))
    let at=0
    for(const part of parts){bytes.set(part,at);at+=part.length}
    const mesh=this.handle()
    this.put(bytes)
    this.host.meshKey='mesh'+mesh.slot
    const triangleCount=this.run('ui_text',ui.runs.length,bytes.length,options.depth,options.bevelSize,options.bevelSegments,options.scale)
    if(triangleCount===-3)throw new Api.OutOfMemoryErrorError()
    if(triangleCount===-4)invalid('extrudeUiSurface')
    if(triangleCount===-5)throw new Api.FontNotLoadedError({slot:undefined})
    if(triangleCount===-6)throw new Api.FontInvalidError({detail:'invalid font binary'})
    if(triangleCount<1)throw new Api.FontExtrudeFailedError({slot:0,text:undefined,detail:'failed to shape or extrude UI text'})
    this.meshes.set(mesh.slot,mesh)
    const b=this.host.bounds,c=this.host.counts
    return {mesh,triangleCount,minX:b[0]!,minY:b[1]!,minZ:b[2]!,maxX:b[3]!,maxY:b[4]!,maxZ:b[5]!,
      glyphCount:c[0]!,lineCount:c[1]!,nonOutlineGlyphCount:c[2]!}
  }
  extrudeSvg(markup:Uint8Array,options:Api.SvgExtrudeOptions):Api.SvgExtrudeMeshResult{
    this.full('extrudeSvg')
    const mesh=this.handle()
    this.host.meshKey='mesh'+mesh.slot
    this.host.feature=''
    const triangleCount=this.svg(markup,options.mode,options.width,options.height,0,2,0,0,options)
    if(triangleCount===-2)throw new Api.UnsupportedSvgExtrusionFeatureError({feature:this.host.feature})
    if(triangleCount<1)throw new Api.InvalidSvgError({detail:'Invalid or empty extrusion'})
    this.meshes.set(mesh.slot,mesh)
    const b=this.host.bounds
    return {mesh,triangleCount,minX:b[0]!,minY:b[1]!,minZ:b[2]!,maxX:b[3]!,maxY:b[4]!,maxZ:b[5]!,
      fellBackToPlane:!!this.host.feature,unsupportedFeature:this.host.feature||undefined}
  }
  dispose(){
    if(this.token){
      if(this.mod.exports.silk_release_fonts)this.run('release_fonts')
      this.run('dispose')
    }
    this.token=0
    this.assets.clear();this.surfaces.clear();this.meshes.clear()
  }
  [Symbol.dispose](){this.dispose()}
}

class Module {
  isDisposed=false
  isPoisoned=false
  private scene?:Scene
  constructor(readonly instance:WebAssembly.Instance,readonly silkHost:EngineHost,readonly ui?:WebAssembly.Module){}
  get exports(){return this.instance.exports}
  get memory(){return this.exports.memory as WebAssembly.Memory}
  call(name:string,...args:number[]){
    if(this.isDisposed)throw new Api.SilkDisposedInstanceError(name)
    return (this.exports['silk_'+name] as (...args:number[])=>number)(...args)
  }
  GfxScene={create:(w:number,h:number,selector:string,id:bigint)=>{
    this.scene=new Scene(this,id,w,h)
    return this.scene
  }}
  slabView(n:number){return this.scene?.slab(n)??invalid('Scene unavailable')}
  dispose(){this.scene?.dispose();this.isDisposed=true}
  [Symbol.dispose](){this.dispose()}
}
export async function instantiateSilk(module:WebAssembly.Module,opts?:InstantiateOptions){
  const host=new EngineHost(opts?.silk)
  // Packages embed the Studio frame pipeline guest beside the reactor.
  const studio=WebAssembly.Module.customSections(module,'silk.studio')[0]
  if(studio&&!host.studioWasm&&(opts?.silk as {profile?:string}|undefined)?.profile!=='compact')host.studioWasm=new Uint8Array(studio)
  const imports=host.bindings()
  const instance=await WebAssembly.instantiate(module,{...imports,webgpu:imports.env!})
  host.attach(instance)
  opts?.onInstantiate?.(instance)
  const ui=WebAssembly.Module.customSections(module,'silk.silkui')[0]
  return new Module(instance,host,ui?await WebAssembly.compile(ui):undefined) as unknown as Api.BindgenApiModule
}
