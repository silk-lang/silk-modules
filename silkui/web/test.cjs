// Runs the counter in silkui/web/main.vel in Chromium on a WebGPU canvas and
// clicks it, as ui-tree-window's `browser test --click 90,35` does upstream.
// The frames are read back from the canvas texture the page draws on.
//   xvfb-run -a node silkui/web/test.cjs .vel-cache/out/ui-web-window
// Headless Chromium loses its WebGPU instance once a canvas is configured, so
// the browser runs with a window; set WEBGPU_HEADLESS=1 where that works.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '../..');
const FILES = {
  '/app-host.mjs': path.join(__dirname, 'app-host.mjs'),
  '/window-host.js': path.join(root, 'window/browser/window-host.js'),
  '/imports.js': path.join(root, 'window/browser/imports.js'),
  '/keys.js': path.join(root, 'window/browser/keys.js'),
};

const near = (pixel, rgb) => rgb.every((value, i) => Math.abs(pixel[i] - value) <= 8);

async function run() {
  const wasm = fs.readFileSync(process.argv[2]);
  const names = WebAssembly.Module.exports(new WebAssembly.Module(wasm)).map(e => e.name).sort();
  assert.deepEqual(names, ['memory', 'ui_web_main']);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    headless: process.env.WEBGPU_HEADLESS === '1',
    args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-features=Vulkan'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 });
    page.on('pageerror', error => console.error(error));
    if (process.env.DEBUG) page.on('console', message => console.log('page:', message.text()));
    await page.route('**/*', route => {
      const file = new URL(route.request().url()).pathname;
      if (file === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><style>body{margin:0}</style><body>' });
      if (file === '/app.wasm') return route.fulfill({ contentType: 'application/wasm', body: wasm });
      if (!FILES[file]) return route.abort();
      return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(FILES[file]) });
    });
    await page.goto('http://localhost/');
    const frame = () => page.evaluate(() => Promise.race([window.app.next,
      new Promise((_, reject) => setTimeout(() => reject(new Error(window.app.error ?? ('no frame, code ' + window.app.code))), 10000))])
      .then(({ width, height, rgba, error }) => {
        if (error) throw new Error(error + ' code ' + window.app.code);
        const at = (x, y) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
        // The button is 180 by 70 logical pixels in the middle of a 400 by 250 window.
        let light = 0;
        for (let y = height / 2 - 20; y < height / 2 + 20; y++)
          for (let x = width / 2 - 100; x < width / 2 + 100; x++) if (at(x, y)[1] > 230 && at(x, y)[2] > 230) light++;
        return { width, height, corner: at(4, 4), button: at(width / 2 - 140, height / 2), light };
      }));
    const latest = () => page.evaluate(() => window.app.latest)
      .then(({ width, height, rgba, error }) => {
        if (error) throw new Error(error + ' code ' + window.app.code);
        const at = (x, y) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
        // The button is 180 by 70 logical pixels in the middle of a 400 by 250 window.
        let light = 0;
        for (let y = height / 2 - 20; y < height / 2 + 20; y++)
          for (let x = width / 2 - 100; x < width / 2 + 100; x++) if (at(x, y)[1] > 230 && at(x, y)[2] > 230) light++;
        return { width, height, corner: at(4, 4), button: at(width / 2 - 140, height / 2), light };
      });
    await page.evaluate(async () => {
      const { runApp, unsupported } = await import('/app-host.mjs');
      const why = unsupported();
      if (why) throw new Error(why);
      window.app = {};
      window.app.done = runApp({
        wasm: '/app.wasm', container: document.body,
        started: running => { window.app.running = running; window.app.next = running.presenter.nextFrame(1); },
      }).then(code => { window.app.code = code; }, error => { window.app.error = String(error?.stack ?? error); });
    });
    await page.waitForFunction(() => window.app.next || window.app.error);
    const first = await frame();
    assert.equal(first.width, 800, 'the canvas holds device pixels');
    assert.equal(first.height, 500);
    assert.ok(near(first.corner, [0xf9, 0xfa, 0xfb]), `background ${first.corner}`);
    assert.ok(near(first.button, [0x25, 0x63, 0xeb]), `blue button ${first.button}`);
    assert.ok(first.light > 100, 'the label is drawn');
    // Keep a capture armed so a frame presented between two requests is not
    // lost: the app only presents when something changes.
    await page.evaluate(() => {
      const arm = () => {
        window.app.next = window.app.running.presenter.nextFrame(1)
          .then(frame => { window.app.latest = frame; arm(); return frame; });
      };
      window.app.latest = null;
      arm();
    });
    const box = await page.locator('canvas').boundingBox();
    assert.equal(Math.round(box.width), 400);
    assert.equal(Math.round(box.height), 250);
    await page.mouse.click(box.x + 200, box.y + 125);
    // Hover and press can present before the click's own update.
    let clicked = null;
    for (const start = Date.now(); Date.now() - start < 10000;) {
      await page.waitForFunction(() => window.app.latest || window.app.error, null, { timeout: 10000 });
      clicked = await latest();
      if (near(clicked.button, [0x16, 0xa3, 0x4a])) break;
      await page.waitForTimeout(50);
    }
    assert.ok(near(clicked.button, [0x16, 0xa3, 0x4a]), `green button after a click ${clicked.button}`);
    assert.ok(clicked.light > 100, 'the new label is drawn');
    console.log('Silk UI window host ran the counter on a WebGPU canvas:', process.argv[2]);
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
