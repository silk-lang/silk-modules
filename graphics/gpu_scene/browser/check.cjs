// Run the gpu_scene browser guest in Chromium with WebGPU:
//   node graphics/gpu_scene/browser/check.cjs build/wasm/<backend>/gpu_scene.wasm
// Exit status codes below 0 from scene_poll mirror the native test's.
const { withPage } = require('../../../gpu/task_browser/runner.cjs');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const root = resolve(__dirname, '../../..');
const wasm = readFileSync(process.argv[2]);
const reference = readFileSync(resolve(root, 'graphics/gpu_scene/tests/reference.zlib'));
const modules = {
  '/scene.mjs': 'graphics/gpu_scene/browser/scene.mjs',
  '/webgpu-host.mjs': 'gpu/browser/host.mjs',
  '/generated_schema.mjs': 'gpu/browser/generated_schema.mjs',
  '/heap.mjs': 'gfx/wasm/web/heap.mjs',
};
async function run() {
  return withPage({webgpu:true, timeoutMs:300000}, async page => {
    await page.route('**/*', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({contentType:'text/html', body:'<!DOCTYPE html><title>Silk gpu_scene</title>'});
      if (path === '/scene.wasm') return route.fulfill({contentType:'application/wasm', body:wasm});
      if (path === '/reference.zlib') return route.fulfill({contentType:'application/octet-stream', body:reference});
      if (!modules[path]) return route.abort();
      return route.fulfill({contentType:'text/javascript', body:readFileSync(resolve(root, modules[path]))});
    });
    await page.goto('http://localhost/');
    const result = await page.evaluate(async () => {
      if (!navigator.gpu) throw new Error('navigator.gpu is unavailable');
      const { runScenes } = await import('/scene.mjs');
      const load = async path => new Uint8Array(await (await fetch(path)).arrayBuffer());
      return runScenes({ wasm: await load('/scene.wasm'), reference: await load('/reference.zlib') });
    });
    process.stdout.write(result.log);
    for (const failure of result.failures) console.error('WebGPU error:', failure);
    if (result.status !== 1)
      throw new Error(`gpu_scene browser check failed: status ${result.status}, ${result.judged} judged, ${result.failed} over tolerance`);
    if (result.failures.length) throw new Error('WebGPU reported errors');
    console.log(`${result.judged} upstream comparisons passed on browser WebGPU`);
  });
}
run().catch(e => { console.error(e); process.exitCode = 1; });
