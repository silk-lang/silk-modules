// Freestanding Silk host shared by the SVG and shaping guests. The exports
// are synchronous, never retain a heap pointer and never own JS buffers.
export async function instantiate(source) {
  source = await source
  if (typeof source === 'string' || source instanceof URL) source = await fetch(source)
  if (typeof Response !== 'undefined' && source instanceof Response) {
    if (!source.ok) throw new Error(`WebAssembly fetch failed with HTTP ${source.status}`)
    source = await source.arrayBuffer()
  }
  let memory, inputs, outputs, top
  const live = new Map()
  const bins = new Map()
  const input = (slot, pointer, length) => {
    if (inputs[slot].length !== length) throw new RangeError('wrong input size')
    new Uint8Array(memory.buffer, pointer, length).set(inputs[slot])
  }
  const output = (kind, pointer, length) => {
    outputs.push([kind, new Uint8Array(memory.buffer, pointer, length).slice()])
  }

  // Stack and data are below the initial memory size. Grow only in page
  // units and discard all temporary allocations at the end of a request.
  // Recycle equal-sized blocks within a request for repeated SVG elements.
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
  // Single-precision fused multiply-add. The f32 product is exact in f64; the
  // sum is rounded to odd so the final rounding to f32 is correct.
  const bits = new Float64Array(1)
  const word = new BigInt64Array(bits.buffer)
  const fmaf = (a, b, c) => {
    const p = a * b
    const s = p + c
    if (!Number.isFinite(s) || s === 0) return Math.fround(s)
    const v = s - p
    const err = (p - (s - v)) + (c - v)
    bits[0] = s
    if (err !== 0 && (word[0] & 1n) === 0n) word[0] += (err > 0) === (s > 0) ? 1n : -1n
    return Math.fround(bits[0])
  }
  // C fmin and fmax return the other operand when one is NaN.
  const fmin = (a, b) => Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.min(a, b)
  const fmax = (a, b) => Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.max(a, b)
  const math = {
    sqrt: Math.sqrt, cbrt: Math.cbrt, sin: Math.sin, cos: Math.cos,
    sinf: Math.sin, cosf: Math.cos, logf: Math.log, roundf: x => x < 0 ? -Math.round(-x) : Math.round(x),
    tan: Math.tan, hypot: Math.hypot, ceil: Math.ceil, floor: Math.floor,
    trunc: Math.trunc, log: Math.log, atan2: Math.atan2, pow: Math.pow, fmod: (x, y) => x % y,
    fmaf, fmin, fmax,
  }
  const host = { input, output }
  const env = { ...host, ...math, malloc, calloc, realloc, free, posix_memalign }
  const result = await WebAssembly.instantiate(source, { host, math, env })
  const guest = (result.instance ?? result).exports
  memory = guest.memory
  const base = memory.buffer.byteLength
  return (name, slots, args) => {
    if (inputs) throw new Error('recursive guest call')
    inputs = slots
    outputs = []
    top = base
    try {
      const status = guest[name](...args)
      return { status, outputs }
    } finally {
      inputs = outputs = undefined
      live.clear()
      bins.clear()
    }
  }
}
