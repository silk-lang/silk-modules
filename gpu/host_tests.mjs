import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

for (const path of process.argv.slice(2)) {
  const { instance } = await WebAssembly.instantiate(await readFile(path));
  const { webgpu_alloc: alloc, webgpu_free: free, webgpu_test_used: used, memory } = instance.exports;
  const sizes = [0, 1, 3, 7, 8, 15, 16, 17, 256, 4095, 65536];
  function cycle() {
    const ptrs = sizes.map((n, i) => {
      const ptr = alloc(n);
      assert(ptr && !(ptr % 16));
      new Uint8Array(memory.buffer, ptr, n).fill(i + 1);
      return ptr;
    });
    for (let i = ptrs.length - 1; i >= 0; --i) {
      const ptr = ptrs[i], n = sizes[i];
      assert(new Uint8Array(memory.buffer, ptr, n).every(byte => byte === i + 1));
      free(ptr, n);
    }
  }
  cycle();
  const highWater = used();
  for (let i = 0; i < 50; ++i) cycle();
  assert.equal(used(), highWater);
  assert.equal(alloc(0xffffffff), 0);
  assert.equal(alloc(0xfffffff8), 0);
  assert.equal(alloc(0x10000000), 0);
  free(0, 8);
  console.log("WebGPU wasm32 host allocation checks passed", path);
}
