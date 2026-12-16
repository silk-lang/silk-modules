const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const dir = join(__dirname, '../../build/js-bench/dist/web');
async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    const page = await browser.newPage({viewport:{width:400,height:300}});
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/*', route => {
      const file = new URL(route.request().url()).pathname.slice(1);
      if (file==='computed.html') return route.fulfill({ contentType:'text/html', body:readFileSync(join(__dirname,file)) });
      if (!file) return route.fulfill({contentType:'text/html',body:readFileSync(join(dir,'index.html'))});
      if (!/^assets\/[A-Za-z0-9_-]+\.js$/.test(file)) return route.abort();
      return route.fulfill({contentType:'text/javascript',body:readFileSync(join(dir,file))});
    });
    await page.goto('https://ui.test/');
    await page.getByText('Click me',{exact:true}).waitFor();
    for (let k=1; k<=10; k++) {
      await page.mouse.click(110,50);
      await page.getByText('Clicked '+k+' times',{exact:true}).waitFor();
    }
    await page.locator('input').fill('Ada');
    await page.getByText('Hello ADA',{exact:true}).waitFor();
    await page.mouse.click(290,50);
    await page.getByText('Row 999 of 1000',{exact:true}).waitFor({state:'attached'});
    console.log('React DOM comparison passed');
    if (process.argv.includes('--computed')) {
      await page.goto('https://ui.test/computed.html',{timeout:600000});
      const lines = await page.evaluate(() => window.results);
      assert.equal(lines.length,8);
      console.log(lines.join('\n'));
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
run().catch(e=>{ console.error(e); process.exitCode = 1; });
