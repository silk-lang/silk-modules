// Engine frame benchmark in headless Chromium, for this package and for
// the original Silk's. Both serve their own dist at /pkg/ and render the same scene: 64
// boxes and tori, 8 point lights, the default sun and post effects, 512x512.
//
//   node gfx/wasm/bench-engine.mjs <silk dist> <original dist> [runs]
//
// Runs alternate between the two packages. Each run opens a fresh page, so
// shader caches inside the browser profile are cleared by a fresh profile.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/node-tools/node_modules/playwright'); }

const [silkDist, originalDist, runsArg] = process.argv.slice(2);
if (!silkDist || !originalDist) {
  console.error('usage: node gfx/wasm/bench-engine.mjs <silk dist> <original dist> [runs]');
  process.exit(2);
}
const runs = Number(runsArg) || 5;

const page = `<!doctype html><canvas id=c width=512 height=512></canvas><script type=module>
import { Light, Material, PostFx, Transform, createEngine } from '/pkg/index.js';
const canvas = document.getElementById('c');
const t0 = performance.now();
const engine = await createEngine({ canvas, width: 512, height: 512, profile: 'full' });
const created = performance.now() - t0;
engine.instances.reserve(64);
for (let i = 0; i < 64; i++) {
  engine.instances.set(i, { geometry: i % 2 ? 'torus' : 'box', material: Material.standard({
    baseColor: { r: 0.3 + (i % 7) * 0.1, g: 0.5, b: 0.9 - (i % 5) * 0.1, a: 1 }, metallic: (i % 4) / 3, roughness: 0.2 + (i % 3) * 0.2 }) });
}
const lights = [];
for (let i = 0; i < 8; i++) {
  const a = i / 8 * Math.PI * 2;
  lights.push(Light.makePointLight({ x: Math.cos(a) * 3, y: 1.5, z: Math.sin(a) * 3 }, { x: 1, y: 0.9, z: 0.8 }, { intensity: 3, range: 10 }));
}
const camera = { eye: { x: 0, y: 3, z: 8 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, fovYRad: 0.9, near: 0.1, far: 100 };
const frame = (t) => {
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) - 3.5, z = Math.floor(i / 8) - 3.5;
    engine.instances.setTransform(i, x * 0.8, Math.sin(t + i) * 0.2, z * 0.8, t * 0.3, t * 0.2 + i, 0, 0.3, 0.3, 0.3);
  }
  engine.instances.compose(64);
  engine.instances.render({ mood: 'cyber', timeSec: t, aspect: 1, camera, sun: Light.defaultSunLight,
    postfx: PostFx.defaultPostFx, prismOrb: { enabled: false, modelMat4: Transform.toMat4(Transform.identity) }, lights }, 0);
};
const settle = () => new Promise(requestAnimationFrame);
const t1 = performance.now();
frame(0);
const firstCpu = performance.now() - t1;
await engine.gpuIdle();
const firstGpu = performance.now() - t1 - firstCpu;
await settle();
const first = performance.now() - t1;
if (window.__COUNTS__) console.log('counts', JSON.stringify(window.__COUNTS__));
const times = [];
for (let i = 1; i <= 20; i++) {
  const s = performance.now();
  frame(i / 60);
  await engine.gpuIdle();
  await settle();
  times.push(performance.now() - s);
}
times.sort((a, b) => a - b);
window.__RESULT__ = { created, first, firstCpu, firstGpu, steady: times[10] };
</script>`;

function serve(dist) {
  const server = http.createServer((req, res) => {
    const url = (req.url ?? '/').split('?')[0];
    if (url === '/' || url === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page);
    }
    if (!url.startsWith('/pkg/')) { res.writeHead(404); return res.end(); }
    const file = path.resolve(dist, url.slice(5));
    if (!file.startsWith(path.resolve(dist)) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const type = file.endsWith('.js') || file.endsWith('.mjs') ? 'text/javascript' : file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
    res.writeHead(200, { 'content-type': type });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const chrome = process.env.CHROME_BIN || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
async function once(dist) {
  const server = await serve(dist);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gfx-bench-'));
  const context = await playwright.chromium.launchPersistentContext(userDataDir, {
    headless: !process.env.DISPLAY, executablePath: chrome,
    args: ['--enable-unsafe-webgpu', '--no-sandbox', '--use-angle=swiftshader', '--enable-features=Vulkan',
      '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--use-vulkan=swiftshader'],
  });
  try {
    const p = await context.newPage();
    if (process.env.BENCH_COUNT) p.on('console', (m) => m.text().startsWith('counts') && console.log(m.text()));
    if (process.env.BENCH_COUNT) await p.addInitScript(() => {
      const c = window.__COUNTS__ = {};
      for (const name of ['createRenderPipeline', 'createComputePipeline', 'createShaderModule', 'createTexture', 'createBuffer', 'createBindGroup']) {
        const f = GPUDevice.prototype[name];
        GPUDevice.prototype[name] = function (d) { c[name] = (c[name] ?? 0) + 1; if (name === 'createRenderPipeline' || name === 'createComputePipeline') (c.list ??= []).push(`${Math.round(performance.now())}:${d.label ?? ''}:${(d.vertex ?? d.compute)?.entryPoint}:${(d.fragment?.targets ?? []).map((t) => t?.format).join('+')}`); if (name === 'createTexture') (c.tex ??= []).push(`${Math.round(performance.now())}:${[].concat(d.size).join('x')}:${d.format}`); if (name === 'createShaderModule') c.wgslBytes = (c.wgslBytes ?? 0) + d.code.length; return f.call(this, d); };
      }
      const s = GPUQueue.prototype.submit;
      GPUQueue.prototype.submit = function (b) { c.submits = (c.submits ?? 0) + 1; return s.call(this, b); };
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const cdp = process.env.BENCH_PROFILE ? await context.newCDPSession(p) : undefined;
    if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    await p.waitForFunction(() => window.__RESULT__ || null, null, { timeout: 600000 }).catch(() => {});
    const r = await p.evaluate(() => window.__RESULT__);
    if (!r) throw new Error(`no result: ${errors.join('; ')}`);
    if (process.env.BENCH_SHOT) await p.locator('canvas').screenshot({ path: `${process.env.BENCH_SHOT}-${dist === silkDist ? 'silk' : 'original'}.png` });
    if (process.env.BENCH_COUNT) console.log('after', await p.evaluate(() => (window.__COUNTS__.list ?? []).length));
    if (cdp) {
      // BENCH_PROFILE=1 prints the main thread's top self times for the run.
      const { profile } = await cdp.send('Profiler.stop');
      const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
      profile.samples.forEach((id, i) => {
        const f = byId.get(id).callFrame, k = `${f.functionName} ${f.url.split('/').pop()}:${f.lineNumber}`;
        self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas[i] ?? 0));
      });
      console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / 1000).toFixed(1)}ms ${k}`).join('\n'));
    }
    return r;
  } finally {
    await context.close();
    server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const results = { silk: [], original: [] };
for (let i = 0; i < runs; i++) {
  const order = i % 2 ? ['original', 'silk'] : ['silk', 'original'];
  for (const name of order) {
    const r = await once(name === 'silk' ? silkDist : originalDist);
    results[name].push(r);
    console.log(name, JSON.stringify(r));
  }
}
const sizeOf = (dist) => {
  const file = path.join(dist, 'assets/gfx-full.wasm');
  const raw = fs.readFileSync(file);
  return `${raw.length} / ${require('node:zlib').gzipSync(raw, { level: 9 }).length}`;
};
console.log('| Metric | Original | Silk |');
console.log('|---|---:|---:|');
for (const key of ['created', 'first', 'firstCpu', 'firstGpu', 'steady']) {
  console.log(`| ${key} (ms) | ${median(results.original.map((r) => r[key])).toFixed(0)} | ${median(results.silk.map((r) => r[key])).toFixed(0)} |`);
}
console.log(`| gfx-full.wasm raw / gzip (bytes) | ${sizeOf(originalDist)} | ${sizeOf(silkDist)} |`);
