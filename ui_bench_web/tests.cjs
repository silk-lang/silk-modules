// Exercise the packaged entry through Loom's unmodified worker or SSR host.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

async function run(dir) {
  const pageHtml = readFileSync(join(dir,'index.html'),'utf8');
  const ssr = pageHtml.includes('data-silk-html');
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => { console.error(e); errors.push(String(e)); });
    page.on('console', m => { if (m.type()==='error') console.error(m.text()); });
    await page.route('**/*', route => {
      const file = new URL(route.request().url()).pathname.slice(1);
      if (!file) return route.fulfill({ contentType:'text/html', body:pageHtml.replace(
        'mount({ wasm:', 'window.before = document.querySelector("#run"); window.handle = await mount({ wasm:'
      ) });
      if (file === 'css/currentStyle.css') return route.fulfill({contentType:'text/css',body:''});
      if (!['dist/bench.wasm','dist/silk-ui-dom.js'].includes(file)) return route.abort();
      return route.fulfill({contentType:file.endsWith('.js') ? 'text/javascript':'application/wasm',body:readFileSync(join(dir,file))});
    });
    page.setDefaultTimeout(30000);
    await page.goto('https://ui.test/');
    await page.waitForFunction(() => window.handle && document.querySelector('#tbody'));
    assert.equal(await page.evaluate(() => before === document.querySelector('#run')),ssr);
    assert.equal(await page.evaluate(() => !!handle.worker),!ssr);
    const click = selector => page.evaluate(s => document.querySelector(s).click(),selector);
    const rows = n => page.waitForFunction(n => document.querySelector('#tbody').rows.length === n,n);
    await rows(0);
    const start = Date.now();
    await click('#run');
    await rows(1000);
    console.log(dir,ssr ? 'SSR' : 'worker','first 1000 rows',Date.now()-start,'ms');
    assert.deepEqual(await page.evaluate(() => {
      const body = document.querySelector('#tbody');
      window.initial = [...body.rows];
      return [initial[0].cells[0].textContent, initial[0].cells[1].textContent,initial[999].cells[0].textContent];
    }),['1','important yellow cookie','1000']);
    await click('#tbody tr:nth-child(2) a');
    await page.waitForFunction(() => initial[1].className === 'danger');
    await click('#swaprows');
    await page.waitForFunction(() => initial[1] === document.querySelector('#tbody').rows[998]);
    assert.ok(await page.evaluate(() => initial.every((node,i) => {
      const row = document.querySelector('#tbody').rows[i===1?998:i===998?1:i];
      return node === row && (row.className==='danger') === (i===1);
    })));
    await click('#tbody tr:first-child a');
    await page.waitForFunction(() => initial[0].className === 'danger' && !initial[1].className);
    await click('#update');
    await click('#update');
    await page.waitForFunction(() => initial[0].cells[1].textContent.endsWith(' !!! !!!'));
    assert.ok(await page.evaluate(() => initial.every((row,i) =>
      row.cells[1].textContent.endsWith(' !!! !!!') === (i%10 === 0))));
    await click('#tbody tr:first-child span');
    await rows(999);
    await click('#swaprows');
    await page.waitForFunction(() => document.querySelector('#tbody').rows[998] === initial[2]);
    await click('#add');
    await rows(1999);
    assert.equal(await page.evaluate(() => document.querySelector('#tbody').rows[999].cells[0].textContent),'1001');
    await click('#clear');
    await rows(0);
    const lots = Date.now();
    await click('#runlots');
    await rows(10000);
    console.log(dir,'10000 rows',Date.now()-lots,'ms');
    await click('#tbody tr:last-child a');
    await page.waitForFunction(() => document.querySelector('#tbody .danger')?.cells[0].textContent === '12000');
    await click('#runlots');
    await page.waitForFunction(() => document.querySelector('#tbody').rows[9999]?.cells[0].textContent === '22000');
    await click('#clear');
    await rows(0);
    assert.deepEqual(errors,[]);
    await page.evaluate(() => handle.close());
    console.log(dir,'keyed operations passed');
  } finally { await browser.close(); }
}
run(process.argv[2] || 'build/wasm/direct/bench-web').catch(e => { console.error(e); process.exitCode = 1; });
