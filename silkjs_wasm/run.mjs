// Instantiate a command with just the selected input script available.
// WASI uses wasi-libc. The direct freestanding backend imports this small
// libc surface from env. Neither path delegates JS evaluation to Node.
import { readFileSync, writeSync } from 'node:fs';
import { dirname, basename, resolve } from 'node:path';
import { randomFillSync } from 'node:crypto';

const [wasm, ...args] = process.argv.slice(2);
if (!wasm) {
  console.error('usage: node run.mjs FILE.wasm [args...]');
  process.exit(2);
}
const mod = new WebAssembly.Module(readFileSync(wasm));
const hasFile = basename(wasm).startsWith('silkjs-wasm-') && args.length && !['-e', '--eval', '-h', '--help'].includes(args[0]);

if (WebAssembly.Module.imports(mod).some(x => x.module === 'wasi_snapshot_preview1')) {
  const { WASI } = await import('node:wasi');
  const preopens = {};
  if (hasFile) {
    const file = resolve(args[0]);
    preopens['/input'] = dirname(file);
    args[0] = '/input/' + basename(file);
  }
  const wasi = new WASI({ version: 'preview1', args: [wasm, ...args], preopens, returnOnExit: true });
  const guest = new WebAssembly.Instance(mod, wasi.getImportObject());
  process.exitCode = wasi.start(guest);
} else {
  process.exitCode = freestanding(mod, [wasm, ...args]);
}

function freestanding(mod, args) {
  let memory, high;
  let input, offset;
  const bytes = () => new Uint8Array(memory.buffer);
  const view = () => new DataView(memory.buffer);
  const blocks = new Map(), reusable = new Map();

  // Allocations begin beyond the declared linear memory (including stack).
  // Recycle equal-sized blocks and keep live pointers stable across growth.
  function allocate(n, alignment = 16) {
    if (n < 0 || !Number.isSafeInteger(n)) return 0;
    const size = Math.max(16, Math.ceil(n / 16) * 16);
    const pool = reusable.get(size);
    let p;
    if (alignment <= 16 && pool?.length) p = pool.pop();
    else {
      p = Math.ceil(high / alignment) * alignment;
      const end = p + size;
      if (end > 0x7fffffff) return 0;
      if (end > memory.buffer.byteLength) {
        try { memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536)); }
        catch { return 0; }
      }
      high = end;
    }
    blocks.set(p, size);
    return p;
  }
  function free(p) {
    if (p === 0) return;
    const size = blocks.get(p);
    if (!size) throw new Error('invalid free');
    blocks.delete(p);
    if (!reusable.has(size)) reusable.set(size, []);
    reusable.get(size).push(p);
  }
  const env = {
    malloc: allocate, free,
    memcpy(dst, src, n) { bytes().copyWithin(dst, src, src + n); return dst; },
    memmove(dst, src, n) { bytes().copyWithin(dst, src, src + n); return dst; },
    memset(dst, c, n) { bytes().fill(c, dst, dst + n); return dst; },
    memcmp(lhs, rhs, n) {
      const data = bytes();
      for (let i = 0; i < n; i++) {
        const d = data[lhs + i] - data[rhs + i];
        if (d) return d;
      }
      return 0;
    },
    calloc(n, size) {
      const p = allocate(n * size);
      if (p) bytes().fill(0, p, p + n * size);
      return p;
    },
    realloc(p, n) {
      if (!p) return allocate(n);
      const old = blocks.get(p);
      if (!old) throw new Error('invalid realloc');
      if (n <= old && n > 0) return p;
      const next = allocate(n);
      if (next) {
        bytes().copyWithin(next, p, p + Math.min(old, n));
        free(p);
      }
      return next;
    },
    posix_memalign(slot, alignment, n) {
      const p = allocate(n, alignment);
      if (!p) return 12;
      view().setUint32(slot, p, true);
      return 0;
    },
    clock_gettime(id, p) {
      if (id !== 0 && id !== 1) return -1;
      const t = id === 0 ? BigInt(Date.now()) * 1000000n : process.hrtime.bigint();
      view().setBigUint64(p, t / 1000000000n, true);
      view().setBigUint64(p + 8, t % 1000000000n, true);
      return 0;
    },
    getentropy(p, n) { randomFillSync(bytes(), p, n); return 0; },
    write(fd, p, n) {
      if (fd !== 1 && fd !== 2) return -1;
      return writeSync(fd, bytes(), p, n);
    },
    fopen() {
      if (!hasFile) return 0;
      try { input = readFileSync(args[1]); offset = 0; return 1; }
      catch { return 0; }
    },
    fread(p, size, n) {
      const count = Math.min(n, Math.floor((input.length - offset) / size));
      bytes().set(input.subarray(offset, offset + count * size), p);
      offset += count * size;
      return count;
    },
    ferror() { return 0; },
    fclose() { input = undefined; return 0; },
    fmod: (x, y) => x % y,
  };
  for (const fn of ['sqrt', 'sin', 'cos', 'log', 'exp', 'ceil', 'floor', 'trunc', 'pow']) {
    env[fn] = Math[fn];
  }
  const guest = new WebAssembly.Instance(mod, { env });
  memory = guest.exports.memory;
  high = memory.buffer.byteLength;
  const argv = env.calloc(args.length + 1, 4);
  args.forEach((s, i) => {
    const text = Buffer.from(s + '\0');
    const p = allocate(text.length);
    bytes().set(text, p);
    view().setUint32(argv + i * 4, p, true);
  });
  return guest.exports.guest_main(args.length, argv);
}
