// Run Vite's output directly, including the Silk CSS sidecar when present.
// The examples directory is read-only. No network service is required.
const { chromium } = require('playwright');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

const wasm = readFileSync(process.argv[2]);
const examples = process.argv[3];
const tests = {
  'plain-counter':['Clicked 0 times','Clicked 1 time'],
  'react-counter':['CLICK ANYWHERE','CLICKED'],
  // Built with the original @silkui/vite plugin alone: a SILKCSS app.sheet.
  'react-counter-silkcss':['CLICK ANYWHERE','CLICKED'],
  'foldkit-counter':['CLICK ANYWHERE','CLICKED'],
  'text-showcase':['of Words'],
  'browser-globals':['body is an element'],
  'effect-ui-showcase':['Signal'],
  'prosemirror-editor':['Hello world'],
  'three-canvas':['THREE.JS ON WEBGPU','CLICKED'],
};
async function run() {
  const gpu = process.argv[4] === 'three-canvas';
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',
    args:gpu ? ['--enable-unsafe-webgpu','--use-angle=swiftshader','--use-vulkan=swiftshader','--disable-vulkan-surface'] : [],
  });
  try {
    for (const [name,[before,after]] of Object.entries(tests)) {
      if (name === 'three-canvas' && !gpu) continue;
      if (process.argv[4] && process.argv[4] !== name) continue;
      const path = name === 'react-counter-silkcss' ? join(examples,'react-counter','dist-silk') : join(examples,name,'dist');
      if (!existsSync(join(path,'app.js'))) continue;
      const sheet = ['app.vcs','app.sheet'].find(file => existsSync(join(path,file)));
      const styles = !!sheet;
      const adapt = ['browser-globals','effect-ui-showcase','prosemirror-editor'].includes(name);
      const script = adapt ? await (await import('./page-globals.mjs')).adaptPage(join(path,'app.js')) : readFileSync(join(path,'app.js'));
      const page = await browser.newPage({viewport:{width:1024,height:768}});
      const errors = [];
      page.on('pageerror', e => { errors.push(String(e)); console.error(e); });
      page.on('console', m => { if (m.type() === 'error' || process.env.UI_DEBUG) console.error(m.text()); });
      await page.route('**/*', route => {
        const file = new URL(route.request().url()).pathname.slice(1);
        if (!file) return route.fulfill({ contentType:'text/html', body:`<!doctype html>
          <style>body,html{width:100%;height:100%;margin:0;overflow:hidden}</style>
          <script type="module">
          import {runJsApp} from '/js-host.js';
          try { window.host = await runJsApp({wasm:'/app.wasm', app:'/app.js', gpuReadback:${gpu}, styles:${styles ? "'/"+sheet+"'" : 'null'}}); }
          catch(e) { window.failure = String(e.stack || e); }
          </script>` });
        if (file === 'app.wasm') return route.fulfill({contentType:'application/wasm',body:wasm});
        if (file === 'app.js' || file === sheet) {
          return route.fulfill({contentType:file === 'app.js' ? 'text/javascript':'application/octet-stream',body:file === 'app.js' ? script : readFileSync(join(path,file))});
        }
        // The host and the modules it imports (wire, style, WebGPU, editing,
        // HTML and forms) come from browser/.
        if (!/^[\w-]+\.(m?js)$/.test(file) || !existsSync(join(__dirname,'browser',file))) return route.abort();
        return route.fulfill({contentType:'text/javascript',body:readFileSync(join(__dirname,'browser',file))});
      });
      page.setDefaultTimeout(20000);
      await page.goto('https://ui.test/');
      await page.waitForFunction(() => window.host || window.failure);
      const failure = await page.evaluate(() => window.failure);
      if (failure) throw new Error(name+' '+failure);
      const contains = text => page.waitForFunction(value => [...host.nodes.values()].some(n => n.text.includes(value)),text);
      await contains(before);
      if (adapt) assert.equal(await page.evaluate(() => host.page.document !== document),true);
      if (name === 'browser-globals') {
        await contains('keys 0');
        assert.equal(await page.evaluate(() => host.page.platformChecks()),'');
        await page.locator('canvas').focus();
        await page.keyboard.press('A');
        await contains('keys 1');
        await contains('hash #/keys/1');
        assert.equal(await page.evaluate(() => host.page.document.title),'mutations seen');
      }
      if (name === 'effect-ui-showcase') {
        await page.waitForFunction(() => [...host.nodes.values()].some(n => n.image?.naturalWidth));
      }
      if (name === 'prosemirror-editor') {
        assert.equal(await page.evaluate(() => host.page.paragraphs()),'Hello world / Second paragraph');
        await page.evaluate(() => {
          const editor = host.page.editor;
          editor.dispatch(editor.state.tr.insertText("!",12));
        });
        await contains('Hello world!');
      }
      const info = await page.evaluate(() => ({
        count: host.nodes.size,
        styled: [...host.nodes.values()].filter(n => n.resolved && Object.keys(n.resolved).length).length,
        box:[...host.nodes.values()].find(n => n.attrs.testId === 'counter')?.rect,
      }));
      if (gpu) {
        await page.waitForFunction(() => {
          const canvas = [...host.nodes.values()].find(record => record.kind === 5);
          if (!canvas?.surface || !canvas.rect) return false;
          const [x,y,w,h] = canvas.rect;
          const pixels = host.ctx.getImageData(x,y,w,h).data;
          for (let i=0;i<pixels.length;i+=64) {
            if (pixels[i+2] > 100 && pixels[i+3] === 255) return true;
          }
          return false;
        });
      }
      if (after) {
        const [x,y,w,h] = info.box;
        assert.ok(w > 0 && h > 0);
        await page.mouse.click(x+w/2,y+h/2);
        await contains(after);
      }
      await page.evaluate(() => host.close());
      assert.deepEqual(errors,[]);
      console.log(name,info.count,'nodes',styles ? 'with '+sheet : 'inline','passed');
      await page.close();
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
