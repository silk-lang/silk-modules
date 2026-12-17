// Optional integration checks using Chromium, local assets and an isolated
// browser context. Every request is fulfilled from an explicit fixture list.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const wasm = readFileSync(process.argv[2]);
const files = [
  'web/browser/index.html', 'web/browser/js-host.js', 'web/browser/wire.mjs',
  'web/browser/style.mjs', 'web/browser/webgpu.mjs', 'web/browser/editing.mjs', 'web/browser/html.mjs',
  'web/browser/forms.mjs', 'examples/app.js', 'examples/demo.js', 'core.js',
];
async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    const cases = ['app','demo','geometry','selectors','computed-style','selection','canvas'];
    for (const test of cases) {
      const small = test !== 'demo';
      const page = await browser.newPage({viewport:{width:1024,height:768}});
      const errors = [];
      page.on('pageerror', e => { errors.push(String(e)); console.error(e); });
      page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
      await page.route('**/*', route => {
        const name = new URL(route.request().url()).pathname.slice(1);
        if (name === 'examples/app.js') {
          return route.fulfill({ contentType:'text/javascript',body:readFileSync(join(__dirname,test === 'canvas' ? '.' : '..','examples',test+'.js')) });
        }
        if (name === 'web/app.wasm') return route.fulfill({contentType:'application/wasm',body:wasm});
        if (!files.includes(name)) return route.abort();
        return route.fulfill({contentType:name.endsWith('html') ? 'text/html' : 'text/javascript',body:readFileSync(join(__dirname,'..',name))});
      });
      page.setDefaultTimeout(7500);
      await page.goto('http://ui.test/web/browser/index.html'+(small ? '?small':''));
      await page.waitForFunction(() => window.appHost || document.querySelector('pre'));
      assert.equal(await page.evaluate(() => document.querySelector('pre')?.textContent || ''),'');
      if (test === 'canvas') {
        const pixels = await page.evaluate(() => [24,72,120].map(x => [...appHost.ctx.getImageData(x,24,1,1).data]));
        for (const pixel of pixels) assert.deepEqual(pixel,[36,104,206,255]);
      } else if (test === 'geometry') {
        await page.evaluate(() => {
          for (let i=0;i<3;i++) {
            if (i) appHost.frame();
            geometryAfterFrame(i);
          }
        });
        assert.ok(await page.evaluate(() => geometryChecked));
      } else if (test === 'selectors') {
        assert.ok(await page.evaluate(() => selectorsChecked));
      } else if (test === 'computed-style') {
        assert.ok(await page.evaluate(() => computedStyleChecked));
      } else if (test === 'selection') {
        await page.mouse.move(1,8);
        await page.mouse.down();
        await page.mouse.move(399,8);
        await page.mouse.up();
        await page.evaluate(() => selectionAfterDrag());
        await page.mouse.click(1,8);
        await page.evaluate(() => selectionAfterPreventedPress());
        assert.ok(await page.evaluate(() => selectionChecked));
      } else if (small) {
        const pixels = (x,y) => page.evaluate(([x,y]) => [...appHost.ctx.getImageData(x,y,1,1).data],[x,y]);
        assert.deepEqual(await pixels(90,60),[0,100,200,255]);
        await page.mouse.click(90,60);
        await page.waitForFunction(() => appHost.nodes.get(app.label.nodeId).text === 'Clicked 1');
        assert.equal(await page.evaluate(() => app.button.offsetHeight),70);
        await page.keyboard.type('a');
        await page.waitForFunction(() => window.typed === 'a|insertText|a');
      } else {
        const size = () => page.evaluate(() => appHost.nodes.get(appHost.root).rect.slice(2,4));
        assert.deepEqual(await size(),[1024,768]);
        await page.mouse.click(512,384);
        await page.waitForFunction(() => Array.from(appHost.nodes.values()).some(record => record.text === '1'));
        await page.setViewportSize({width:900,height:630});
        await page.waitForFunction(() => appHost.width === 900 && appHost.height === 630);
        assert.deepEqual(await size(),[900,630]);
      }
      await page.evaluate(() => appHost.close());
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('Chromium passed',test);
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
