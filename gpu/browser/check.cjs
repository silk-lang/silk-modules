// Run a real browser canvas at two sizes and compare the composited pixels.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

async function main(paths) {
  assert(paths.length, 'Pass at least one path to the WebAssembly guest');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    headless: process.env.WEBGPU_HEADFUL !== '1',
    args: ['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-unsafe-swiftshader',
      '--enable-features=Vulkan,CDPScreenshotNewSurface','--disable-vulkan-surface',
      ...(process.platform==='linux' ? ['--use-vulkan=swiftshader'] : [])],
  });
  const origin = 'http://127.0.0.1:8123/';
  try {
    for (const guest of paths) {
      const page = await browser.newPage({ viewport: { width: 256, height: 128 } });
      page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
      page.on('pageerror', err => console.error(err));
      const files = new Map([
        ['/', ['text/html','<!doctype html><style>body{margin:0}</style>']],
        ['/guest.wasm', ['application/wasm',fs.readFileSync(guest)]],
      ]);
      for (const name of ['host.mjs','generated_schema.mjs','runner.mjs','canvas-test.mjs']) {
        files.set('/'+name,['text/javascript',fs.readFileSync(path.join(__dirname,name))]);
      }
      await page.route('**/*', route => {
        const url = route.request().url();
        const file = url.startsWith(origin) && files.get(new URL(url).pathname);
        if (!file) return route.abort();
        return route.fulfill({ contentType:file[0], body:file[1] });
      });
      await page.goto(origin);
      const { samples } = require('./fixtures.json');
      const results = await page.evaluate(async () => {
        const { runSamples } = await import('./runner.mjs');
        return runSamples('./guest.wasm');
      });
      assert.equal(results.length,samples.length);
      for (const [i,sample] of samples.entries()) {
        const result = results[i];
        assert.equal(result.index,i);
        const reference = PNG.sync.read(fs.readFileSync(path.join(__dirname,sample.png)));
        assert.equal(result.width,reference.width);
        assert.equal(result.height,reference.height);
        assert.equal(result.rgba.length,reference.data.length);
        let different=0, maximum=0;
        for (let offset=0;offset<reference.data.length;offset+=4) {
          let delta=0;
          for (let c=offset;c<offset+4;c++) delta=Math.max(delta,Math.abs(reference.data[c]-result.rgba[c]));
          if (delta>sample.tolerance) different++;
          maximum=Math.max(maximum,delta);
        }
        assert(different<=sample.maxDifferentPixels,sample.name+' differs at '+different+' pixels');
        if (sample.compute) {
          const { count, multiplier, addend } = sample.compute;
          assert.equal(result.compute.length,count);
          for (let j=0;j<count;j++) assert.equal(result.compute[j],j*multiplier+addend);
        }
        console.log(path.basename(guest),sample.name,'pixels over tolerance',different,'maximum delta',maximum);
      }
      const canvas = await page.evaluate(async () => {
        const { runCanvas } = await import('./canvas-test.mjs');
        const result = await runCanvas(await (await fetch('./guest.wasm')).arrayBuffer());
        globalThis.releaseCanvas = result.cleanup;
        return { frames:result.frames, rgba:result.expectedRGBA };
      });
      try {
        assert.deepEqual(canvas.frames,[{width:64,height:64},{width:96,height:48}]);
        const picture = PNG.sync.read(await page.locator('#gpu-test').screenshot());
        assert.equal(picture.width,96);
        assert.equal(picture.height,48);
        for (let i=0;i<picture.data.length;i++) {
          const want = canvas.rgba[i%4];
          assert(Math.abs(picture.data[i]-want)<=2,
            'Composited channel '+i+' was '+picture.data[i]+', expected '+want);
        }
      } finally { await page.evaluate(() => globalThis.releaseCanvas()); }
      console.log(path.basename(guest), 'canvas configured, resized, composited and released');
      await page.close();
    }
  } finally { await browser.close(); }
}

main(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
