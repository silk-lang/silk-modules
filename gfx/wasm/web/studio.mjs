// Studio frame pipeline in the browser. The Silk guest runs the native
// CanvasEngine and drives WebGPU through the C-ABI host shared with gpu/browser.
// Each frame renders into the engine's own target; the host copies it onto
// the canvas, or reads it back on request.
import { WebGPUHost } from './webgpu-host.mjs'
import { heap } from './heap.mjs'

const encoder = new TextEncoder()

export async function createStudio({ canvas, width, height, wasmBytes, wasmUrl, gpu, onError } = {}) {
  const bytes = wasmBytes ?? await (await fetch(wasmUrl ?? new URL('./gfx-studio.wasm', import.meta.url))).arrayBuffer()
  const host = new WebGPUHost({ gpu, onError })
  const libc = { allocations: new Map(), input: () => 0, output: () => {} }
  const { env } = heap(libc)
  const module = await WebAssembly.compile(bytes)
  const imports = { ...env, ...host.imports }
  let memory
  const mem = () => new Uint8Array(memory.buffer)
  const libcExtra = {
    memcpy: (d, s, n) => { mem().copyWithin(d, s, s + n); return d },
    memmove: (d, s, n) => { mem().copyWithin(d, s, s + n); return d },
    memset: (d, v, n) => { mem().fill(v & 255, d, d + n); return d },
    memcmp: (a, b, n) => { const m = mem(); for (let i = 0; i < n; i++) if (m[a + i] !== m[b + i]) return m[a + i] - m[b + i]; return 0 },
    roundf: x => Math.sign(x) * Math.round(Math.abs(x)), fmodf: (x, y) => x % y, exp2f: x => 2 ** x,
  }
  // Single precision C math maps to the double precision Math function.
  for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
    if (from !== 'env' || kind !== 'function' || imports[name]) continue
    if (libcExtra[name]) imports[name] = libcExtra[name]
    else if (name.endsWith('f') && typeof Math[name.slice(0, -1)] === 'function') imports[name] = Math[name.slice(0, -1)]
    else if (typeof Math[name] === 'function') imports[name] = Math[name]
  }
  const instance = await WebAssembly.instantiate(module, { env: imports })
  memory = instance.exports.memory
  libc.attach(instance)
  host.attach(instance)
  const call = (name, ...args) => host.call(name, ...args)
  if (call('studio_create', width, height) < 1) throw new Error('studio_create failed')
  for (;;) {
    const state = call('studio_poll')
    if (state > 0) break
    if (state < 0) throw new Error('WebGPU device request failed')
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  const device = () => host.table.entries.size && [...host.table.entries.values()].find(e => e.type === 'WGPUDevice')?.object
  const gpuDevice = device()
  let context
  if (canvas) {
    canvas.width = width
    canvas.height = height
    context = canvas.getContext('webgpu')
    context.configure({ device: gpuDevice, format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST, alphaMode: 'premultiplied' })
  }
  const put = data => {
    const ptr = call('studio_slab', data.length)
    if (!ptr && data.length) throw new Error('studio_slab failed')
    new Uint8Array(instance.exports.memory.buffer, ptr, data.length).set(data)
    return data.length
  }
  const texture = () => {
    const raw = call('studio_texture')
    return raw ? host.table.get(raw) : undefined
  }
  const app = {
    instance, host, device: gpuDevice, put, call, texture,
    get width() { return width }, get height() { return height },
    profile(studio) { if (call('studio_profile', studio ? 1 : 0) < 0) throw new Error('setProfile failed') },
    loadFont(data) { if (call('studio_font', put(data)) < 1) throw new Error('Invalid font') },
    setText(slot, text, weight = 400, depth = 0.2, bevel = 0.02) {
      const n = put(encoder.encode(text))
      const triangles = call('studio_text', slot, n, weight, depth, bevel)
      if (triangles < 0) throw new Error('setText failed')
      return triangles
    },
    shaderGraph(mood) { if (call('studio_graph', mood) < 1) throw new Error('Shader graph update failed') },
    // Render one SK3D v1 packet. Returns the draw count.
    render(packet, retained = false) {
      const draws = call('studio_render', put(packet), retained ? 1 : 0, 0, 0)
      if (draws < 0) throw new Error(`studio_render failed (${draws})`)
      if (context) {
        const source = texture()
        const encoder = gpuDevice.createCommandEncoder()
        encoder.copyTextureToTexture({ texture: source }, { texture: context.getCurrentTexture() }, [width, height])
        gpuDevice.queue.submit([encoder.finish()])
      }
      return draws
    },
    resize(w, h) {
      if (call('studio_resize', w, h) < 0) throw new Error('Resize failed')
      width = w; height = h
      if (canvas) { canvas.width = w; canvas.height = h }
    },
    async readback() {
      const source = texture()
      const row = Math.ceil(width * 4 / 256) * 256
      const buffer = gpuDevice.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
      const encoder = gpuDevice.createCommandEncoder()
      encoder.copyTextureToBuffer({ texture: source }, { buffer, bytesPerRow: row }, [width, height])
      gpuDevice.queue.submit([encoder.finish()])
      await buffer.mapAsync(GPUMapMode.READ)
      const mapped = new Uint8Array(buffer.getMappedRange())
      const pixels = new Uint8Array(width * height * 4)
      for (let y = 0; y < height; y++) pixels.set(mapped.subarray(y * row, y * row + width * 4), y * width * 4)
      buffer.unmap()
      buffer.destroy()
      return { width, height, pixels }
    },
    lost() { return call('studio_lost') > 0 },
    dispose() { call('studio_dispose') },
  }
  return app
}
