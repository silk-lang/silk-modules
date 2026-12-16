import { createCanvas } from "@silkui/core";
import { mount, createBox } from "@silkui/core";

const canvas = createCanvas(64, 32);
mount(createBox({ width: 96, height: 64 }, canvas));
const shaderCode = "@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {" +
  "let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3)); return vec4f(p[i],0,1); }" +
  "@fragment fn fs()->@location(0) vec4f { return vec4f(0.25, 0.5, 1, 1); }";

navigator.gpu.requestAdapter().then(adapter => {
  adapter.requestDevice().then(device => {
  const scratch = device.createBuffer({size:4,usage:GPUBufferUsage.COPY_DST,mappedAtCreation:true});
  const mapping = scratch.getMappedRange();
  new Uint8Array(mapping).set([1,2,3,4]);
  scratch.unmap();
  if (mapping.byteLength !== 0) throw new Error("Mapped bytes not detached");
  device.queue.writeBuffer(scratch,0,new Uint8Array([5,6,7,8]));
  scratch.destroy();
  const format = navigator.gpu.getPreferredCanvasFormat();
  const context = canvas.getContext("webgpu");
  context.configure({ device, format });
  const shader = device.createShaderModule({ code: shaderCode });
  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module: shader, entryPoint: "vs" },
    fragment: { module: shader, entryPoint: "fs", targets: [{format}] }
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [{ view: context.getCurrentTexture().createView(),
      clearValue: [1,0,0,1], loadOp: "clear", storeOp: "store" }]
  });
  pass.setPipeline(pipeline);
  pass.setScissorRect(8, 8, 48, 16);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  print("GPU submitted");
  // Exercise raw little-endian WORK_DONE and the per-batch reply accessors.
  __ui.gpuReplies = count => {
    if (count !== 1 || __ui.gpuReply(0,0) !== 19 || __ui.gpuReply(0,1) !== 0 ||
        __ui.gpuReply(0,4) !== 0 || !__ui.gpuReplyBytes(0,[])) throw new Error("Missing GPU reply");
    print("Queue drained");
  };
  __ui.gpu([12,0,0,0,35,0,0,0,19,0,0,0,device._id,0,0,0]);
  requestAnimationFrame(() => requestAnimationFrame(() => desktop.quit(0)));
  }).catch(error => { print("GPU device failed",error.name,error.message);desktop.quit(1); });
}).catch(error => { print("GPU failed", error.name, error.message); desktop.quit(1); });
