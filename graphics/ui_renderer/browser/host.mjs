// Device half of the Silk comparison guest. GPU commands use the same WGSL,
// storage layouts and draw order as the native graphics_ui_renderer package.
import { instantiate } from '../../../fonts/wasm/runtime.mjs';

const names = ['shadow', 'quad', 'path', 'underline', 'mono', 'poly', 'layer', 'layer', 'blur', 'adjust'];
const sources = new Map();
const premultiplied = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
function shader(name) {
  if (!sources.has(name)) sources.set(name, fetch(new URL('../shaders/'+name+'.wgsl',import.meta.url))
    .then(r => { if (!r.ok) throw new Error('Missing shader '+name); return r.text(); }));
  return sources.get(name);
}

class Renderer {
  constructor(device) {
    this.device = device;
    this.pipelines = new Map();
  }
  async compile(kind, format) {
    const parts = [];
    if (kind < 6) parts.push(shader('common'));
    if (kind === 4 || kind === 5) parts.push(shader('sprite'));
    if (kind === 6 || kind === 7) parts.push(shader('blend'));
    parts.push(shader(names[kind]));
    const module = this.device.createShaderModule({ code:(await Promise.all(parts)).join('\n'),label:names[kind] });
    const target = { format };
    if (kind <= 6) target.blend = {color:premultiplied,alpha:premultiplied};
    return this.device.createRenderPipelineAsync({
      label:names[kind],layout:'auto',vertex:{module,entryPoint:'vs'},
      fragment:{module,entryPoint:'fs',targets:[target]},
    });
  }
  async pipeline(kind,format) {
    const key = format + kind;
    if (!this.pipelines.has(key)) this.pipelines.set(key,this.compile(kind,format));
    return this.pipelines.get(key);
  }

  async render(outputs,guest,token) {
    const slots = new Map(outputs);
    const [width,height] = new Uint32Array(slots.get(0).buffer);
    const [bgra,clear] = new Uint32Array(slots.get(4).buffer);
    const commands = new Uint32Array(slots.get(5).buffer);
    const layers = new Float32Array(slots.get(6).buffer);
    const format = bgra ? 'bgra8unorm' : 'rgba8unorm';
    const size = [width,height];
    const device = this.device;
    const pipes = [];
    const need = new Set();
    for (let i=0;i<commands.length;i+=4) need.add(commands[i]);
    if (need.has(6)) { need.add(7); need.add(8); need.add(9); }
    await Promise.all([...need].map(async k => { pipes[k] = await this.pipeline(k,format); }));
    const resources = [];
    const own = obj => { resources.push(obj); return obj; };
    const storage = (src,uniform=false) => {
      const usage = uniform ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE;
      const buffer = own(device.createBuffer({size:src.byteLength,usage:usage|GPUBufferUsage.COPY_DST}));
      device.queue.writeBuffer(buffer,0,src);
      return { buffer };
    };
    const target = () => {
      const texture = own(device.createTexture({size,format,usage:GPUTextureUsage.RENDER_ATTACHMENT|
        GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST}));
      return {texture,view:texture.createView()};
    };
    const textures = new Map();
    const tile = (key,mono) => {
      const src = textures.get(key);
      if (!src) throw new Error('Missing texture '+key);
      if (src.views[+mono]) return src.views[+mono];
      // SceneTexture pixels are little-endian RRGGBBAA words. A glyph atlas
      // uses the low byte, which is the R component of an unconverted upload.
      const bytes = mono ? src.bytes : src.bytes.slice();
      if (!mono) for (let i=0;i<bytes.length;i+=4) {
        const a=bytes[i],b=bytes[i+1];
        bytes[i]=bytes[i+3]; bytes[i+1]=bytes[i+2]; bytes[i+2]=b; bytes[i+3]=a;
      }
      const texture = own(device.createTexture({size:src.size,format:'rgba8unorm',
        usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST}));
      device.queue.writeTexture({texture},bytes,{bytesPerRow:src.size[0]*4},src.size);
      return src.views[+mono] = texture.createView();
    };
    const encoder = device.createCommandEncoder();
    const begin = (dst,load=false,c=0) => encoder.beginRenderPass({colorAttachments:[{
      view:dst.view,loadOp:load?'load':'clear',storeOp:'store',
      clearValue:[(c>>>24)/255,((c>>>16)&255)/255,((c>>>8)&255)/255,(c&255)/255],
    }]});
    const draw = (pass,k,resources,count=1,first=0) => {
      const pipeline = pipes[k];
      const entries = Object.entries(resources).map(([binding,resource])=>({binding:Number(binding),resource}));
      const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries});
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      pass.draw(k < 6 ? 6 : 3,count,0,first);
    };
    const filter = (k,d,src,shadow) => {
      const dst = target();
      const pass = begin(dst);
      const bindings = {0:storage(d,true),1:src.view};
      if (shadow) bindings[2] = shadow.view;
      draw(pass,k,bindings);
      pass.end();
      return dst;
    };
    const blur = (src,sigma,clamp=false) => {
      if (!(sigma>0)) return src;
      if (sigma>1000000) throw new RangeError('blur radius');
      const d = new Float32Array(28),u = new Uint32Array(d.buffer);
      u[2]=+clamp; u[6]=width; u[7]=height;
      let scale=1;
      while (sigma/scale>5) {
        src = filter(8,d,src); scale*=2;
        u[6]=Math.ceil(width/scale); u[7]=Math.ceil(height/scale);
      }
      const s=sigma/scale;
      u[1]=Math.ceil(s*3);
      let total=d[12]=1;
      for (let i=1;i<=u[1];i++) {
        d[12+i]=Math.exp(-i*i/(2*s*s));
        total+=2*d[12+i];
      }
      for (let i=0;i<=u[1];i++) d[12+i]/=total;
      u[0]=1; src=filter(8,d,src);
      u[0]=2; src=filter(8,d,src);
      if (scale>1) { u[0]=3; u[1]=scale; src=filter(8,d,src); }
      return src;
    };
    device.pushErrorScope('validation');
    try {
      const globals = storage(new Float32Array([width,height,0,0,0,0,0,0,1,0,0,0,0,0,0,0]),true);
      const streams = [];
      for (let i=0;i<11;i++) {
        const bytes = slots.get(16+i);
        if (bytes) streams[i] = storage(bytes);
      }
      streams[8] ??= storage(new Uint32Array(1));
      streams[10] ??= storage(new Uint32Array(32));
      for (let i=0;i<outputs.length;i++) if (outputs[i][0] === 7) {
        const [key,w,h] = new Uint32Array(outputs[i][1].buffer);
        textures.set(key,{size:[w,h],bytes:outputs[i+1][1],views:[]});
      }
      const pages = [];
      for (let layer=layers.length/100-1;layer>=0;layer--) {
        const output = target();
        const d = new Float32Array(layers.buffer,layer*400,100),u=new Uint32Array(d.buffer,d.byteOffset,100);
        let pass = begin(output,false,layer ? 0 : clear);
        for (let i=u[88]*4;i<u[89]*4;i+=4) {
          const k=commands[i],first=commands[i+1],count=commands[i+2],texture=commands[i+3];
          if (k===6) {
            const child = new Float32Array(layers.buffer,first*400,100);
            const params = new Uint32Array(layers.buffer,first*400,100);
            const [x,y,right,bottom] = child.subarray(96,100);
            if (!(right>x && bottom>y)) continue;
            const source = pages[first];
            let back=source, extra=params[29] ? pages[params[90]] : source, top=source, data=child.subarray(0,60);
            if (params[0]===0) {
              pass.end();
              if (params[29] && params[3]) {
                // The composite reads the blurred backdrop where a blit reads the mask, so keep
                // the layer inside its mask first, as the native renderer does.
                const cut=new Float32Array(60),c=new Uint32Array(cut.buffer);
                c[0]=1; c[29]=1;
                top=target();
                const p=begin(top);
                draw(p,7,{0:storage(cut,true),1:source.view,2:source.view,3:extra.view});
                p.end();
                data=data.slice(); new Uint32Array(data.buffer)[29]=0;
              }
              back=target();
              encoder.copyTextureToTexture({texture:output.texture},{texture:back.texture},size);
              if (params[3]) extra=blur(back,child[92],true);
              pass=begin(output,true);
            }
            pass.setScissorRect(x,y,right-x,bottom-y);
            draw(pass,params[0]===0?7:6,{0:storage(data,true),1:back.view,2:top.view,3:extra.view});
            pass.setScissorRect(0,0,width,height);
          } else {
            const bindings={0:globals,1:streams[k],9:streams[9]};
            if (k===2) { bindings[2]=streams[6]; bindings[3]=streams[7]; }
            else bindings[8]=streams[10];
            if (k===1 || k===2) bindings[7]=streams[8];
            if (k===4 || k===5) bindings[2]=tile(texture,k===4);
            draw(pass,k,bindings,count,first);
          }
        }
        pass.end();
        let image=blur(output,d[91]);
        if (u[86] || d[83]) image=filter(9,d.subarray(60,88),image,d[83]?blur(image,d[93]):image);
        pages[layer]=image;
      }
      const bytesPerRow=Math.ceil(width/64)*256;
      const readback=own(device.createBuffer({size:bytesPerRow*height,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));
      encoder.copyTextureToBuffer({texture:pages[0].texture},{buffer:readback,bytesPerRow},size);
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const result=guest('sample_poll',[new Uint8Array(readback.getMappedRange())],[token]);
      readback.unmap();
      if (result.status!==1) throw new Error('sample_poll failed');
      return { width,height,cpu:slots.get(2),gpu:new Map(result.outputs).get(1) };
    } finally {
      for (const resource of resources) resource.destroy();
      const error=await device.popErrorScope();
      if (error) throw new Error(error.message);
    }
  }
}

export async function makeRunner(wasm) {
  const guest=await instantiate(wasm);
  const adapter=await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('WebGPU adapter unavailable');
  const device=await adapter.requestDevice();
  const renderer=new Renderer(device);
  let busy=false;
  return {
    async run(index,timeout=30000,inputs=[]) {
      if (busy) throw new Error('one live sample per instance');
      busy=true;
      let timer,token;
      try {
        const {status,outputs}=guest('sample_start',inputs,[index]);
        if (!status) throw new Error('sample_start failed for '+index);
        token=status;
        return await Promise.race([
          renderer.render(outputs,guest,token),
          new Promise((_,reject)=>{ timer=setTimeout(()=>{ device.destroy(); reject(new Error('GPU timeout')); },timeout); }),
        ]);
      } finally {
        clearTimeout(timer);
        if (token) guest('sample_drop',[],[token]);
        busy=false;
      }
    },
    close() { device.destroy(); },
  };
}

export async function runSample(wasm,index,timeout=30000,inputs=[]) {
  const runner=await makeRunner(wasm);
  try { return await runner.run(index,timeout,inputs); } finally { runner.close(); }
}
