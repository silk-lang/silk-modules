// Runs a Silk UI app in the page: a wasm32 build of a program whose entry
// point runs silkui.window_host (see main.silk), adapted from ui-tree-window's
// browser/app-host.js at f87d615.
//
//   import { runApp, unsupported } from './app-host.mjs';
//   const why = unsupported();
//   if (!why) await runApp({ wasm: './ui-web-window.wasm', container: document.body });
//
// Each window is a canvas the platform-window host makes in `container`. The
// module paints a window's frame into its own memory as premultiplied
// 0xRRGGBBAA pixels and calls `silkui_web_present`, which uploads them to a
// texture and draws it on the canvas through WebGPU at the canvas's device
// size. Waiting for the next event suspends the module (JSPI), so the page
// keeps running between frames.
import { WindowHost } from './window-host.js';

// window-host.js's event kind for a window asked to close.
const CLOSE_REQUESTED = 7;

const SHADER = `
@group(0) @binding(0) var frame: texture_2d<f32>;
@group(0) @binding(1) var linear: sampler;
struct Out { @builtin(position) position: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let corner = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out: Out;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.uv = corner;
  return out;
}
// The module's 0xRRGGBBAA words sit in memory as A, B, G, R bytes.
@fragment fn fs(in: Out) -> @location(0) vec4f {
  return textureSample(frame, linear, in.uv).abgr;
}`;

/** Why this browser cannot run the app, or undefined when it can. */
export function unsupported(env = globalThis) {
  if (!env.navigator?.gpu) return 'This browser has no WebGPU.';
  if (typeof env.WebAssembly?.Suspending !== 'function' || typeof env.WebAssembly?.promising !== 'function')
    return 'This browser has no WebAssembly JSPI.';
  return undefined;
}

// The C library calls a freestanding Silk module imports: a heap over the
// module's memory, with size classes so freed blocks are reused.
function heap(memoryOf) {
  let top = 0;
  const live = new Map();
  const bins = new Map();
  const bytes = () => new Uint8Array(memoryOf().buffer);
  const classOf = size => Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(size >>> 0, 1))));
  function malloc(size, alignment = 16) {
    const memory = memoryOf();
    if (!top) top = memory.buffer.byteLength;
    const want = classOf(size);
    const list = alignment <= 16 && bins.get(want);
    if (list?.length) {
      const ptr = list.pop();
      live.set(ptr, want);
      return ptr;
    }
    const ptr = Math.ceil(top / alignment) * alignment;
    const end = ptr + want;
    if (end > 0xffff0000) return 0;
    const extra = end - memory.buffer.byteLength;
    if (extra > 0) {
      try { memory.grow(Math.ceil(extra / 65536)); } catch { return 0; }
    }
    top = end;
    live.set(ptr, want);
    return ptr;
  }
  function free(ptr) {
    if (!ptr) return;
    const size = live.get(ptr);
    if (!size) return;
    live.delete(ptr);
    let list = bins.get(size);
    if (!list) bins.set(size, list = []);
    list.push(ptr);
  }
  return {
    malloc: size => malloc(size),
    free,
    calloc(n, size) {
      const total = (n >>> 0) * (size >>> 0);
      const ptr = malloc(total);
      if (ptr) bytes().fill(0, ptr, ptr + total);
      return ptr;
    },
    realloc(ptr, size) {
      if (!ptr) return malloc(size);
      if (!size) { free(ptr); return 0; }
      const old = live.get(ptr);
      if (old >= (size >>> 0)) return ptr;
      const next = malloc(size);
      if (next) {
        bytes().copyWithin(next, ptr, ptr + (old ?? 0));
        free(ptr);
      }
      return next;
    },
    posix_memalign(slot, align, size) {
      if (align < 4 || (align & (align - 1))) return 22;
      const ptr = malloc(size, Math.max(align, 16));
      if (!ptr) return 12;
      new DataView(memoryOf().buffer).setUint32(slot, ptr, true);
      return 0;
    },
    memcpy(dst, src, n) { bytes().copyWithin(dst, src, src + n); return dst; },
    memmove(dst, src, n) { bytes().copyWithin(dst, src, src + n); return dst; },
    memset(dst, value, n) { bytes().fill(value & 255, dst, dst + n); return dst; },
    memcmp(a, b, n) {
      const view = bytes();
      for (let i = 0; i < n; i++) if (view[a + i] !== view[b + i]) return view[a + i] - view[b + i];
      return 0;
    },
  };
}

const MATH = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, floor: Math.floor,
  ceil: Math.ceil, trunc: Math.trunc, atan2: Math.atan2, pow: Math.pow, exp: Math.exp, log: Math.log,
  hypot: Math.hypot, fabs: Math.abs, fmod: (x, y) => x % y,
  sinf: Math.sin, cosf: Math.cos, logf: Math.log, expf: Math.exp, powf: Math.pow, sqrtf: Math.sqrt,
  fma: (x, y, z) => x * y + z, fmaf: (x, y, z) => Math.fround(x * y + z),
  roundf: x => (x < 0 ? -Math.round(-x) : Math.round(x)),
  // C fmin/fmax: a NaN operand gives the other one.
  fmin: (x, y) => (x !== x ? y : y !== y ? x : Math.min(x, y)),
  fmax: (x, y) => (x !== x ? y : y !== y ? x : Math.max(x, y)),
  fminf: (x, y) => (x !== x ? y : y !== y ? x : Math.min(x, y)),
  fmaxf: (x, y) => (x !== x ? y : y !== y ? x : Math.max(x, y)),
};

// Draws module frames on window canvases through one WebGPU device.
class Presenter {
  constructor(device, host) {
    this.device = device;
    this.host = host;
    this.format = 'rgba8unorm';
    this.surfaces = new Map();
    const module = device.createShaderModule({ code: SHADER });
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: navigator.gpu.getPreferredCanvasFormat() }] },
      primitive: { topology: 'triangle-list' },
    });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.presented = 0;
    this.captures = new Map();
    this.watchers = new Map();
  }

  surface(window, width, height) {
    let surface = this.surfaces.get(window);
    const canvas = this.host.windows.get(window)?.canvas;
    if (!canvas) return null;
    if (!surface || surface.canvas !== canvas) {
      const context = canvas.getContext('webgpu');
      if (!context) return null;
      context.configure({ device: this.device, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'premultiplied',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      surface = { canvas, context, texture: null, group: null, width: 0, height: 0 };
      this.surfaces.set(window, surface);
    }
    if (surface.width !== width || surface.height !== height) {
      surface.texture?.destroy();
      surface.texture = this.device.createTexture({
        size: [width, height], format: this.format,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      surface.group = this.device.createBindGroup({
        layout: this.pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: surface.texture.createView() }, { binding: 1, resource: this.sampler }],
      });
      surface.width = width;
      surface.height = height;
    }
    return surface;
  }

  present(window, ptr, width, height) {
    if (!width || !height) return 0;
    const surface = this.surface(window, width, height);
    if (!surface) return 0;
    // The canvas holds device pixels; the frame is stretched over it.
    const scale = this.host.scale();
    const deviceWidth = Math.max(1, Math.round(surface.canvas.clientWidth * scale));
    const deviceHeight = Math.max(1, Math.round(surface.canvas.clientHeight * scale));
    if (surface.canvas.width !== deviceWidth) surface.canvas.width = deviceWidth;
    if (surface.canvas.height !== deviceHeight) surface.canvas.height = deviceHeight;
    const pixels = new Uint8Array(this.host.exports.memory.buffer, ptr, width * height * 4);
    this.device.queue.writeTexture({ texture: surface.texture }, pixels, { bytesPerRow: width * 4 }, [width, height]);
    const encoder = this.device.createCommandEncoder();
    const target = surface.context.getCurrentTexture();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store',
        clearValue: { r: 1, g: 1, b: 1, a: 1 } }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, surface.group);
    pass.draw(3);
    pass.end();
    const once = this.captures.get(window);
    const capture = once ?? this.watchers.get(window);
    let buffer;
    let read;
    if (capture) {
      if (once) this.captures.delete(window);
      const bytesPerRow = Math.ceil(target.width * 4 / 256) * 256;
      buffer = this.device.createBuffer({ size: bytesPerRow * target.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      encoder.copyTextureToBuffer({ texture: target }, { buffer, bytesPerRow }, [target.width, target.height]);
      read = () => buffer.mapAsync(GPUMapMode.READ).then(() => {
        const rows = new Uint8Array(buffer.getMappedRange());
        const rgba = new Uint8Array(target.width * target.height * 4);
        const bgra = target.format.startsWith('bgra');
        for (let y = 0; y < target.height; y++) {
          for (let x = 0; x < target.width; x++) {
            const from = y * bytesPerRow + x * 4;
            const to = (y * target.width + x) * 4;
            rgba[to] = rows[from + (bgra ? 2 : 0)];
            rgba[to + 1] = rows[from + 1];
            rgba[to + 2] = rows[from + (bgra ? 0 : 2)];
            rgba[to + 3] = rows[from + 3];
          }
        }
        buffer.destroy();
        capture({ width: target.width, height: target.height, rgba });
      }, error => { buffer.destroy(); capture({ error: String(error) }); });
    }
    this.device.queue.submit([encoder.finish()]);
    read?.();
    this.presented++;
    return 1;
  }

  /** The device pixels of the next frame `window` presents, as { width, height, rgba }. */
  nextFrame(window) {
    return new Promise(resolve => this.captures.set(window, resolve));
  }

  /**
   * Hands every frame `window` presents from now on to `seen`, as nextFrame
   * does for one. Readbacks finish in the order frames were presented, so the
   * last call holds the newest frame. `null` stops watching.
   */
  watch(window, seen) {
    if (seen) this.watchers.set(window, seen);
    else this.watchers.delete(window);
  }

  forget(window) {
    this.watchers.delete(window);
    this.surfaces.get(window)?.texture?.destroy();
    this.surfaces.delete(window);
  }
}

/**
 * Instantiates `wasm` and calls `entry` (default `ui_web_main`) through JSPI.
 * Resolves to the entry point's return code when the app ends. `started`
 * hears `{ host, presenter, instance }` once the module is running.
 * `imports` adds functions the module imports from `env`, and `windows`
 * hears `{ close(id) }`, which asks a window to close as a desktop's close
 * button would.
 */
export async function runApp({ wasm, container = document.body, entry = 'ui_web_main', started, imports = {}, windows } = {}) {
  const problem = unsupported();
  if (problem) throw new Error(problem);
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('This browser has no WebGPU adapter.');
  const device = await adapter.requestDevice();
  const host = new WindowHost({ container });
  const presenter = new Presenter(device, host);
  const close = host.silk_window_close.bind(host);
  host.silk_window_close = id => { presenter.forget(id); return close(id); };
  let memory;
  const env = {
    ...MATH,
    ...heap(() => memory),
    ...host.suspendingImports,
    silkui_web_present: (window, ptr, width, height) => presenter.present(window, ptr, width, height),
    ...imports,
  };
  const source = typeof wasm === 'string' || wasm instanceof URL ? fetch(wasm) : wasm;
  const { instance } = source instanceof Promise || source instanceof Response
    ? await WebAssembly.instantiateStreaming(source, { env })
    : await WebAssembly.instantiate(source, { env });
  memory = instance.exports.memory;
  host.attach(instance);
  windows?.({
    close: id => host.push({ kind: CLOSE_REQUESTED, window: id, code: 0, named: 0, modifiers: 0, flags: 0, count: 0, phase: 0,
      x: 0, y: 0, dx: 0, dy: 0, value: 0, start: 0n, end: 0n, texts: [] }),
  });
  started?.({ host, presenter, instance });
  try {
    return await host.promising(entry)();
  } finally {
    device.destroy();
  }
}
