// A subset of ui-js/src/webgpu.js using the same numeric wire records.
// The embedded VM uses ordinary byte arrays. A {number} field is an f64.
import { createElement } from "@silkui/core";
const send = fields => globalThis.__silkUI(3000, fields);
const f = number => ({number});
const id = obj => obj ? obj._id : 0;
const formats = {"r8unorm":1,"rgba8unorm":22,"rgba8unorm-srgb":23,"bgra8unorm":27,
                 "bgra8unorm-srgb":28,"depth24plus":46,"depth32float":48};
const vertexFormats = {float32:28,float32x2:29,float32x3:30,float32x4:31,uint32:32};
let next = 0;
let ticket = 0;
const deferred = new Map();
globalThis.__deliverGPU = reply => {
  const request = deferred.get(reply.token);
  if (!request) return false;
  deferred.delete(reply.token);
  if (reply.status !== 0) {
    if (request.op === 1 && reply.status === 1) request.resolve(null);
    else request.reject(new Error(reply.text || "GPU request failed"));
    return true;
  }
  try {
    const value = (request.op === 1 || request.op === 2) ? JSON.parse(reply.text) : reply;
    request.resolve(request.transform ? request.transform(value) : value);
  } catch (error) { request.reject(error); }
  return true;
};
function ask(fields,transform) {
  try {
    const result = send(fields);
    if (result === null) return new Promise((resolve,reject) => {
      deferred.set(fields[1], {op:fields[0],transform,resolve,reject});
    });
    return Promise.resolve(transform?transform(result):result);
  }
  catch (error) { return Promise.reject(error); }
}
function info(reply) {
  const descriptor = reply;
  const limits = {};
  const names = ("maxTextureDimension1D maxTextureDimension2D maxTextureDimension3D maxTextureArrayLayers " +
    "maxBindGroups maxBindGroupsPlusVertexBuffers maxBindingsPerBindGroup maxDynamicUniformBuffersPerPipelineLayout " +
    "maxDynamicStorageBuffersPerPipelineLayout maxSampledTexturesPerShaderStage maxSamplersPerShaderStage " +
    "maxStorageBuffersPerShaderStage maxStorageTexturesPerShaderStage maxUniformBuffersPerShaderStage " +
    "maxUniformBufferBindingSize maxStorageBufferBindingSize minUniformBufferOffsetAlignment minStorageBufferOffsetAlignment " +
    "maxVertexBuffers maxBufferSize maxVertexAttributes maxVertexBufferArrayStride maxInterStageShaderVariables " +
    "maxColorAttachments maxColorAttachmentBytesPerSample maxComputeWorkgroupStorageSize maxComputeInvocationsPerWorkgroup " +
    "maxComputeWorkgroupSizeX maxComputeWorkgroupSizeY maxComputeWorkgroupSizeZ maxComputeWorkgroupsPerDimension").split(" ");
  for (let i=0;i<names.length;i++) limits[names[i]] = descriptor.limits[i];
  return {limits,info:descriptor.info,features:[]};
}

globalThis.GPUBufferUsage = {MAP_READ:1,MAP_WRITE:2,COPY_SRC:4,COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64,STORAGE:128,INDIRECT:256};
globalThis.GPUTextureUsage = {COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,STORAGE_BINDING:8,RENDER_ATTACHMENT:16};
globalThis.GPUMapMode = {READ:1,WRITE:2};
globalThis.GPUShaderStage = {VERTEX:1,FRAGMENT:2,COMPUTE:4};
globalThis.GPUColorWrite = {RED:1,GREEN:2,BLUE:4,ALPHA:8,ALL:15};
let currentReplies = [];
globalThis.__ui.gpuReply = (index,field) => {
  const reply=currentReplies[index];
  if (!reply) return undefined;
  if (field===0) return reply.token;
  if (field===1) return reply.status;
  if (field===2) return reply.number;
  if (field===3) return reply.text;
  if (field===4) return reply.bytes.length;
};
globalThis.__ui.gpuReplyBytes = (index,out) => {
  const reply=currentReplies[index];
  if (!reply || out.length<reply.bytes.length) return false;
  for (let i=0;i<reply.bytes.length;i++) out[i]=reply.bytes[i];
  return true;
};
globalThis.__ui.gpu = function (bytes) {
  const replies = globalThis.__silkUI(3001,bytes);
  if (replies.length && typeof __ui.gpuReplies === "function") {
    queueMicrotask(() => {
      currentReplies=replies;
      __ui.gpuReplies(replies.length);
      currentReplies=[];
    });
  }
  return replies;
};
function texture(key,width,height,format) {
  return {_id:key,width,height,format,
    createView(spec={}) {
      const view = {_id:++next};
      send([21,key,id(view),spec.label||"",formats[spec.format]||0,0,0,4294967295,0,4294967295,1,0]);
      return view;
    },
    destroy(){send([22,key]);}
  };
}
function view(target) { return target && target.createView ? target.createView() : target; }
function pipeline(key) {
  return {_id:key,getBindGroupLayout(index) {
    const layout = {_id:++next};
    send([30,key,index,id(layout)]);
    return layout;
  }};
}
function buffer(device,d) {
  const key = ++next;
  let mode = d.mappedAtCreation ? 2 : 0;
  let mapped = [];
  let start = 0;
  let size = d.size;
  const zeros = n => new Uint8Array(n);
  send([10,device,key,d.label||"",f(d.size),d.usage,!!mode]);
  if (mode) mapped = zeros(size);
  return {_id:key,size,usage:d.usage,
    mapAsync(m,offset=0,length=d.size-offset) {
      return ask([13,++ticket,device,key,m,f(offset),f(length)],r=>{
        start=offset;mode=m;size=length;mapped=m===1?new Uint8Array(r.bytes):zeros(size);
      });
    },
    getMappedRange(offset=start,length=size) {
      if (!mode||offset!==start||length!==size) throw new Error("expected the complete mapped range");
      return mapped.buffer;
    },
    unmap() {
      if (mode===2) send([11,key,f(start),mapped]);
      send([12,key]);
      if (mode) mapped.buffer.transfer(0);
      mode=0;mapped=[];
    },
    destroy(){send([14,key]);}
  };
}
function encoder(device,d) {
  const stream = [];
  let active = false;
  let done = false;
  function ready() { if (active||done) throw new Error("encoder unavailable"); }
  function pass() {
    active=true;
    return {
      setPipeline(p){stream.push(1,id(p));},
      setBindGroup(index,group,offsets=[]){stream.push(2,index,id(group),offsets.length,...offsets);},
      setVertexBuffer(index,b,offset=0,size=-1){stream.push(3,index,id(b),f(offset),f(size));},
      setIndexBuffer(b,format,offset=0,size=-1){stream.push(4,id(b),format==="uint16"?1:2,f(offset),f(size));},
      draw(count,instances=1,first=0,base=0){stream.push(5,count,instances,first,base);},
      drawIndexed(n,instances=1,first=0,base=0,start=0){stream.push(6,n,instances,first,base,start);},
      setViewport(x,y,w,h,near,far){stream.push(7,f(x),f(y),f(w),f(h),f(near),f(far));},
      setScissorRect(x,y,w,h){stream.push(8,x,y,w,h);},
      drawIndirect(b,offset){stream.push(11,id(b),f(offset));},
      drawIndexedIndirect(b,offset){stream.push(12,id(b),f(offset));},
      dispatchWorkgroups(x,y=1,z=1){stream.push(13,x,y,z);},
      end(){if(!active)throw new Error("pass already ended");active=false;stream.push(0);}
    };
  }
  return {
    beginComputePass(spec={}){ready();stream.push(2,spec.label||"");return pass();},
    beginRenderPass(spec){
      ready();
      const colors=spec.colorAttachments;
      if (colors.length!==1||spec.depthStencilAttachment) throw new Error("expected one color attachment");
      const color=colors[0];
      const c=color.clearValue||[0,0,0,0];
      const value=Array.isArray(c)?c:[c.r,c.g,c.b,c.a];
      stream.push(1,spec.label||"",1,id(view(color.view)),4294967295,id(view(color.resolveTarget)),
        color.loadOp==="load"?1:2,color.storeOp==="discard"?2:1,f(value[0]),f(value[1]),f(value[2]),f(value[3]),0);
      return pass();
    },
    copyBufferToBuffer(src,from,dst,to,n){ready();stream.push(3,id(src),f(from),id(dst),f(to),f(n));},
    copyTextureToBuffer(src,dst,size){
      ready();stream.push(5,id(src.texture),0,0,0,0,1,id(dst.buffer),f(dst.offset||0),dst.bytesPerRow,
        dst.rowsPerImage||4294967295,size.width||size[0],size.height||size[1],1);
    },
    copyTextureToTexture(src,dst,size){
      ready();stream.push(6,id(src.texture),0,0,0,0,1,id(dst.texture),0,0,0,0,1,size.width||size[0],size.height||size[1],1);
    },
    clearBuffer(b,offset=0,size=-1){ready();stream.push(7,id(b),f(offset),f(size));},
    finish(){ready();done=true;const key=++next;send([31,device,key,d.label||"",...stream,0]);return {_id:key};}
  };
}
function device(key,descriptor) {
  return {_id:key,limits:descriptor.limits,features:descriptor.features,
    queue:{
      writeBuffer(b,offset,data,start=0,count){
        if (data instanceof ArrayBuffer) data = new Uint8Array(data);
        if (count === undefined) count = data.length - start;
        if (start || count !== data.length) data = data.slice(start,start+count);
        send([33,key,id(b),f(offset),data]);
      },
      writeTexture(dst,data,layout,size){
        const p=dst.origin||[0,0,0];
        send([34,key,id(dst.texture),0,p.x||p[0]||0,p.y||p[1]||0,0,1,f(layout.offset||0),layout.bytesPerRow||4294967295,
          layout.rowsPerImage||4294967295,size.width||size[0],size.height||size[1],1,data]);
      },
      submit(commands){send([32,key,commands.length,...commands.map(id)]);},
      onSubmittedWorkDone(){return ask([35,++ticket,key]);}
    },
    createCommandEncoder(d={}){return encoder(key,d);},
    createBuffer(d){return buffer(key,d);},
    createTexture(d){
      const textureId=++next;
      const width=d.size.width||d.size[0],height=d.size.height||d.size[1];
      send([20,key,textureId,d.label||"",width,height,1,1,d.sampleCount||1,2,formats[d.format],d.usage,0]);
      return texture(textureId,width,height,d.format);
    },
    createSampler(d={}){const resource=++next;send([23,key,resource,d.label||"",1,1,1,1,1,1,f(0),f(32),0,1]);return {_id:resource};},
    createShaderModule(d){
      const shader=++next;
      send([27,key,shader,d.label||"",d.code]);
      return {_id:shader,getCompilationInfo(){return ask([38,++ticket,shader],()=>({messages:[]}));}};
    },
    createComputePipeline(d){
      const p=++next;
      send([29,key,p,++ticket,d.label||"",0,id(d.compute.module),d.compute.entryPoint||"main",0]);
      return pipeline(p);
    },
    createRenderPipeline(d){
      const p=++next;
      const buffers=d.vertex.buffers||[];
      const fields=[28,key,p,++ticket,d.label||"",0,id(d.vertex.module),d.vertex.entryPoint||"vs",0,buffers.length];
      for(const b of buffers){
        fields.push(f(b.arrayStride),1,b.attributes.length);
        for(const a of b.attributes)fields.push(vertexFormats[a.format],f(a.offset),a.shaderLocation);
      }
      fields.push(4,0,1,1,0,0,d.multisample?d.multisample.count:1,4294967295,0,1,id(d.fragment.module),
        d.fragment.entryPoint||"fs",0,1,formats[d.fragment.targets[0].format],0,15);
      send(fields);
      return pipeline(p);
    },
    createBindGroup(d){
      const group=++next;
      const request=[26,key,group,d.label||"",id(d.layout),d.entries.length];
      for(const e of d.entries){
        const resource=e.resource;
        if(resource.buffer)request.push(e.binding,0,id(resource.buffer),f(resource.offset||0),f(resource.size||-1));
        else request.push(e.binding,2,id(resource));
      }
      send(request);return {_id:group};
    },
    pushErrorScope(filter){if(filter!=="validation")throw new Error("expected validation");send([36,key,1]);},
    popErrorScope(){try{send([37,++ticket,key]);return Promise.resolve(null);}catch(e){return Promise.resolve(e);}},
    destroy(){send([3,key]);}
  };
}
globalThis.navigator.gpu = {
  getPreferredCanvasFormat(){return "bgra8unorm";},
  requestAdapter(options={}) {
    const key=++next;
    return ask([1,++ticket,key,0,!!options.forceFallbackAdapter],reply=>{
      const descriptor=info(reply);
      return {_id:key,limits:descriptor.limits,info:descriptor.info,features:descriptor.features,
        requestDevice(d={}){
          if(d.requiredFeatures&&d.requiredFeatures.length) return Promise.reject("optional features unavailable");
          const target=++next;
          return ask([2,++ticket,key,target,d.label||"",0,0],answer=>device(target,info(answer)));
        }
      };
    });
  }
};
export function context(canvas) {
  if(canvas._gpuContext)return canvas._gpuContext;
  const key=++next;
  let config=null;
  let current=null;
  const value={canvas,
    configure(d){
      send([40,key,canvas._id,id(d.device),canvas.width,canvas.height,formats[d.format],d.alphaMode!=="premultiplied"]);
      config=d;current=null;
    },
    unconfigure(){send([41,key,canvas._id]);config=null;current=null;},
    getConfiguration(){return config;},
    getCurrentTexture(){
      if(!config)throw new Error("canvas is not configured");
      if(!current){
        const textureId=++next;
        send([42,key,textureId]);
        current=texture(textureId,canvas.width,canvas.height,config.format);
        queueMicrotask(()=>{current=null;});
      }
      return current;
    }
  };
  canvas._gpuContext=value;
  return value;
}
export function createCanvas(width,height) {
  const canvas=createElement("canvas");
  canvas.width=width;canvas.height=height;
  canvas.style.set({width,height});
  canvas.getContext=type=>type==="webgpu"?context(canvas):null;
  return canvas;
}
globalThis.__ui.gpuContext = context;
