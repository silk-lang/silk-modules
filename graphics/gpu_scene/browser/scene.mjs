// Page side of the browser gpu_scene check. The guest records the upstream
// suite on the browser's WebGPU through the C-ABI host, then maps one
// readback per turn of the event loop and judges it with the native
// tolerances.
import { WebGPUHost } from './webgpu-host.mjs'
import { heap } from './heap.mjs'

export async function runScenes({ wasm, reference, timeoutMs = 240000 }) {
  const failures = []
  const host = new WebGPUHost({ onError: error => failures.push(String(error?.message ?? error)) })
  const libc = { allocations: new Map(), input: () => 0, output: () => {} }
  const { env } = heap(libc)
  const module = await WebAssembly.compile(wasm)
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
  const missing = []
  for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
    if (from !== 'env' || kind !== 'function' || imports[name]) continue
    if (libcExtra[name]) imports[name] = libcExtra[name]
    else if (name.endsWith('f') && typeof Math[name.slice(0, -1)] === 'function') imports[name] = Math[name.slice(0, -1)]
    else if (typeof Math[name] === 'function') imports[name] = Math[name]
    else missing.push(name)
  }
  if (missing.length) throw new Error('unresolved guest imports: ' + missing.join(', '))
  const instance = await WebAssembly.instantiate(module, { env: imports })
  memory = instance.exports.memory
  libc.attach(instance)
  host.attach(instance)
  const call = (name, ...args) => host.call(name, ...args)
  const ptr = call('scene_input', reference.length)
  if (!ptr) throw new Error('scene_input failed')
  new Uint8Array(memory.buffer, ptr, reference.length).set(reference)
  if (call('scene_start') < 1) throw new Error('scene_start failed')
  const deadline = performance.now() + timeoutMs
  let status = 0
  while ((status = call('scene_poll')) === 0) {
    if (performance.now() > deadline) throw new Error('scene readback timed out after ' + call('scene_judged') + ' comparisons')
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  const at = call('scene_log'), length = call('scene_log_len')
  const log = new TextDecoder().decode(new Uint8Array(memory.buffer, at, length))
  return { status, judged: call('scene_judged'), failed: call('scene_failures'), log, failures }
}
