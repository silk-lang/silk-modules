// Freestanding persistent heap, using the same ABI as fonts/wasm/runtime.mjs.
// Staging and retained fonts must survive between calls. Scratch allocations
// are owned and freed by Silk at the end of the enclosing scope.
export function heap(host) {
  let memory, top
  const live = host.allocations
  const bins = new Map()
  const input = host.input.bind(host), output = host.output.bind(host)
  function malloc(size, alignment = 16) {
    size = Math.max(16, Math.ceil((size >>> 0) / 16) * 16)
    const freeList = alignment === 16 && bins.get(size)
    if (freeList?.length) {
      const ptr = freeList.pop()
      live.set(ptr, size)
      return ptr
    }
    const ptr = Math.ceil(top / alignment) * alignment
    const end = ptr + size
    if (end > 0x7fffffff) return 0
    const extra = end - memory.buffer.byteLength
    if (extra > 0) {
      try { memory.grow(Math.ceil(extra / 65536)) }
      catch { return 0 }
    }
    top = end
    live.set(ptr, size)
    return ptr
  }
  function free(ptr) {
    if (!ptr) return
    const size = live.get(ptr)
    if (!size) throw new RangeError('invalid guest free')
    live.delete(ptr)
    if (ptr + size === top) top = ptr
    else {
      let list = bins.get(size)
      if (!list) bins.set(size, list = [])
      list.push(ptr)
    }
  }
  function calloc(n, size) {
    const bytes = (n >>> 0) * (size >>> 0)
    if (bytes > 0x7fffffff) return 0
    const ptr = malloc(bytes)
    if (ptr) new Uint8Array(memory.buffer, ptr, bytes).fill(0)
    return ptr
  }
  function realloc(ptr, size) {
    if (!ptr) return malloc(size)
    if (!size) { free(ptr); return 0 }
    const old = live.get(ptr)
    if (!old) throw new RangeError('invalid guest realloc')
    if (old >= (size >>> 0)) return ptr
    const next = malloc(size)
    if (next) {
      new Uint8Array(memory.buffer).copyWithin(next, ptr, ptr + old)
      free(ptr)
    }
    return next
  }
  function posix_memalign(slot, align, size) {
    if (align < 4 || (align & (align - 1))) return 22
    const ptr = malloc(size, Math.max(align, 16))
    if (!ptr) return 12
    new DataView(memory.buffer).setUint32(slot, ptr, true)
    return 0
  }
  // C fmin and fmax return the other operand when one is NaN.
  const fmin = (x, y) => x !== x ? y : y !== y ? x : Math.min(x, y)
  const fmax = (x, y) => x !== x ? y : y !== y ? x : Math.max(x, y)
  const math = {
    fmin, fmax, asin: Math.asin, acos: Math.acos, atan: Math.atan, exp2: x => 2 ** x, log2: Math.log2,
    log10: Math.log10, round: x => Math.sign(x) * Math.round(Math.abs(x)),
    // The f32 product is exact in f64, so fmaf rounds once more at most.
    fma: (x, y, z) => x * y + z, fmaf: (x, y, z) => Math.fround(x * y + z),
    floorf: Math.floor, sinf: Math.sin, cosf: Math.cos, fmaxf: fmax, fminf: fmin, sqrtf: Math.sqrt, powf: Math.pow, atan2f: Math.atan2, fabsf: Math.abs, hypotf: Math.hypot,
    exp: Math.exp, log: Math.log, sqrt: Math.sqrt, cbrt: Math.cbrt, sin: Math.sin, cos: Math.cos,
    tan: Math.tan, hypot: Math.hypot, ceil: Math.ceil, floor: Math.floor,
    trunc: Math.trunc, atan2: Math.atan2, pow: Math.pow, fmod: (x, y) => x % y,
  }
  const io = { input, output }
  const env = { ...io, ...math, malloc, calloc, realloc, free, posix_memalign }
  host.attach = instance => {
    host.exports = instance.exports
    memory = instance.exports.memory
    top = memory.buffer.byteLength
  }
  return { host: io, math, env }
}
