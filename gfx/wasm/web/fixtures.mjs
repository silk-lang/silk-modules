// Adapted from gfx/modules/wasm_motion. GPU callbacks never enter a suspended
// Silk stack. The host validates each mapped image before advancing the poll.
const compose = `
@group(0) @binding(0) var caption:texture_2d<f32>;
@group(0) @binding(1) var cube:texture_2d<f32>;
@group(0) @binding(2) var<uniform> cfg:vec4i;
@vertex fn vs(@builtin(vertex_index) n:u32) -> @builtin(position) vec4f {
  return vec4f(f32(n&1u)*4-1,f32(n&2u)*2-1,0,1);
}
@fragment fn fs(@builtin(position) pos:vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  if (cfg.x==3) {
    if (p.y<128) { return vec4f(0.5); }
    return textureLoad(caption,p-vec2i(0,128),0);
  }
  let bg = vec4f(0.02,0.02,0.06,1);
  if (p.y>=128) { return bg; }
  if (p.x<cfg.z) { return textureLoad(cube,p,0); }
  let j = (p.x-cfg.z)/cfg.w;
  let coord = vec2i((p.x-cfg.z)%cfg.w,p.y-select(0,cfg.y,j==0));
  if (j>1 || coord.y<0 || coord.y>=128) {return bg;}
  let mask = textureLoad(caption,coord,0);
  return mask + bg*(1-mask.a);
}
`
function check(ok,msg) {
  if (!ok) throw new Error('Motion fixture failed: '+msg)
}
function crop(raw,x0,w) {
  let pixels=0, sum=0
  const bytes=new Uint8Array(128*w*4)
  for(let y=0;y<128;y++) {
    const start=(y*512+x0)*4
    bytes.set(raw.subarray(start,start+w*4),y*w*4)
    for(let i=start;i<start+w*4;i+=4) if (raw[i]>200) {sum+=y; pixels++}
  }
  return {bytes,pixels,y:pixels?sum/pixels:0}
}
const same = (a,b) => a.bytes.every((v,i)=>v===b.bytes[i])

// Read half floats portably, including browsers predating Float16Array.
function half(v) {
  const exp=(v>>10)&31
  return ((v&32768)?-1:1)*(exp===0?(v&1023)*2**-24:(1+(v&1023)/1024)*2**(exp-15))
}
function premultiplied(image) {
  const words=new Uint16Array(image.buffer)
  const center=(64*256+128)*4
  for(let j=0;j<4;j++)check(Math.abs(half(words[center+j])-0.5)<=0.03,'HDR panel')
  let edges=0
  for(let i=128*256*4;i<words.length;i+=4) {
    const a=half(words[i+3])
    if(a<0.1||a>0.9) continue
    for(let j=0;j<3;j++) {
      const c=half(words[i+j])
      check(c<=a+0.03&&c>=a*0.85,'premultiplication')
    }
    edges++
  }
  check(edges>=10,'missing glyph edges')
}

function init(h) {
  const d=h.device
  const u=GPUTextureUsage
  const tex=(key,size,format,usage)=>h.keep(key,d.createTexture({size,format,usage:u.RENDER_ATTACHMENT|usage}))
  tex('gridCube',[128,128],'rgba16float',u.TEXTURE_BINDING)
  tex('gridDepth',[128,128],'depth24plus',0)
  tex('gridFloat',[256,256],'rgba16float',u.COPY_SRC)
  tex('gridColor',[512,256],'rgba8unorm',u.COPY_SRC)
  h.buffer('gridParams',16,GPUBufferUsage.UNIFORM)
  const module=d.createShaderModule({code:compose})
  const pipeline=format=>d.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}})
  h.grid={cube:h.pipeline(h.meshShader,'core'),float:pipeline('rgba16float'),color:pipeline('rgba8unorm')}
}
function drawCube(h) {
  const enc=h.device.createCommandEncoder()
  const pass=enc.beginRenderPass({
    colorAttachments:[{view:h.gridCube.createView(),loadOp:'clear',storeOp:'store',clearValue:[0.05,0.08,0.18,1]}],
    depthStencilAttachment:{view:h.gridDepth.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'},
  })
  pass.setPipeline(h.grid.cube)
  pass.setBindGroup(0,h.group,[0])
  pass.setVertexBuffer(0,h.vertices)
  pass.setIndexBuffer(h.indices,'uint32')
  pass.drawIndexed(h.slices[13],1,h.slices[12],h.slices[14])
  pass.end()
  h.device.queue.submit([enc.finish()])
}
function run(h) {
  if (!h.grid) init(h)
  const [id,zero,repeat,down,hidden,lower,live]=h.seeks
  const first=id===2?120:128
  const width=id===2?170:180
  const pipeline=id===3?h.grid.float:h.grid.color
  const output=id===3?h.gridFloat:id===4?h.target:h.gridColor
  const group=h.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
    {binding:0,resource:(id===3?h.large:h.small).createView()},
    {binding:1,resource:h.gridCube.createView()},{binding:2,resource:{buffer:h.gridParams}},
  ]})
  const epoch=h.epoch
  function render(dy) {
    if(h.epoch!==epoch)throw new Error('Fixture cancelled')
    h.write(h.gridParams,new Int32Array([id,dy,first,width]))
    const enc=h.device.createCommandEncoder()
    const pass=enc.beginRenderPass({colorAttachments:[{view:output.createView(),loadOp:'clear',storeOp:'store'}]})
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,group)
    pass.draw(3)
    pass.end()
    if(id===4) {h.submit(enc);return}
    h.device.queue.submit([enc.finish()])
    return id===3?h.readPixels(output,256,256,8):h.readPixels(output,512,256)
  }
  async function validate() {
    if(id===3) return premultiplied(await render(0))
    const sample=async dy=>{
      const raw=await render(dy)
      return [crop(raw,first,width),crop(raw,first+width,width),crop(raw,0,first)]
    }
    if(id===2) {
      const [a,b]=await sample(lower)
      const [c,d]=await sample(down)
      check(c.y>0&&a.y>c.y+15,'reflow translation')
      check(Math.abs(b.y-d.y)<0.01&&same(b,d),'reflow sibling')
    } else {
      await sample(zero)
      const [a,b,cube]=await sample(repeat)
      check(a.pixels>20&&b.pixels>20&&cube.pixels>400,'cube and captions')
      const [out,b2]=await sample(hidden)
      check(out.pixels===0&&same(b,b2),'offscreen clip')
      const [end,b3]=await sample(zero)
      check(same(a,end)&&same(b,b3),'reverse seek')
    }
  }
  if(id!==3)drawCube(h)
  if(id===4)render(live)
  else {
    h.code=0
    h.wait(validate(),()=>{h.code=2})
  }
}
export function fixtureCommand(h,op,bytes) {
  if (op===24) return run(h)
  if (op===32) { h.seeks = new Float32Array(bytes.buffer,bytes.byteOffset,7).slice(); return }
  if (op!==30&&op!==31) throw new Error('Unknown motion command')
  const texture=h.device.createTexture({size:[256,128],format:'rgba8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
  h.keep(op===30?'small':'large',texture)
  h.device.queue.writeTexture({texture},bytes,{bytesPerRow:1024},[256,128])
}
