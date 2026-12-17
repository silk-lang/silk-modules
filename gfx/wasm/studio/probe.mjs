// Headless Chromium check of the studio guest: open a device, render the SK3D
// fixture in both profiles and compare against a native readback if given.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')
const files = {
  '/studio.mjs': join(root, 'gfx/wasm/web/studio.mjs'),
  '/heap.mjs': join(root, 'gfx/wasm/web/heap.mjs'),
  '/webgpu-host.mjs': join(root, 'gpu/browser/host.mjs'),
  '/generated_schema.mjs': join(root, 'gpu/browser/generated_schema.mjs'),
  '/gfx-studio.wasm': process.argv[2] ?? join(here, 'studio-direct.wasm'),
  '/frame.bin': join(root, 'gfx/engine/example/frame.bin'),
  '/font.ttf': join(root, 'fonts/fixtures/Amiri-Regular.subset.ttf'),
}
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--use-vulkan=swiftshader', '--disable-vulkan-surface', '--ignore-gpu-blocklist'] })
const page = await browser.newPage()
page.on('console', m => console.log('page:', m.text()))
await page.route('http://localhost:4173/**', route => {
  const path = new URL(route.request().url()).pathname
  if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<canvas id=c></canvas>' })
  const file = files[path]
  if (!file) return route.fulfill({ status: 404 })
  route.fulfill({ body: readFileSync(file), contentType: path.endsWith('.mjs') ? 'text/javascript' : path.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' })
})
await page.goto('http://localhost:4173/')
const result = await page.evaluate(async () => {
  const { createStudio } = await import('/studio.mjs')
  const packet = new Uint8Array(await (await fetch('/frame.bin')).arrayBuffer())
  const app = await createStudio({ canvas: null, width: 128, height: 96 })
  const out = {}
  app.device.lost.then(i => console.log('device lost', i.reason, i.message))
  // console.log('same device', app.device === [...app.host.table.entries.values()].find(e => e.type === 'WGPUDevice')?.object, [...app.host.table.entries.values()].map(e=>e.type).filter((v,i,a)=>a.indexOf(v)===i).join(','))
  const hash = px => { let h = 2166136261; for (const b of px) h = Math.imul(h ^ b, 16777619) >>> 0; return h }
  for (const studio of [0, 1]) {
    app.profile(studio)
    const draws = app.render(packet)
    console.log('rendered', studio, draws, app.lost())
    await new Promise(r=>setTimeout(r,50))
    const { pixels } = await app.readback()
    out[studio ? 'studio' : 'compact'] = { draws, hash: hash(pixels), center: [...pixels.subarray((48 * 128 + 64) * 4, (48 * 128 + 64) * 4 + 4)] }
  }
  const t0 = performance.now()
  for (let i = 0; i < 60; i++) app.render(packet)
  await app.device.queue.onSubmittedWorkDone()
  out.frameMs = (performance.now() - t0) / 60
  out.lost = app.lost()
  app.dispose()
  return out
}).catch(e => ({ error: String(e?.stack ?? e) }))
console.log(JSON.stringify(result))
await browser.close()
