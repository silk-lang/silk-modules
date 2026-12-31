import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const fixture = process.env.LOOM_BROWSER_WASM;
const markup = `<!doctype html><meta charset="utf-8">
  <main data-agent-key="first">
  <input id="field" type="text" data-loom-agent="input" aria-label="Title"><output></output>
  <button type="button" data-loom-agent="button" data-agent-confirm="Confirm" data-command="choose">Protected</button>
  </main>
  <aside></aside><section id="panel"><strong>Panel</strong></section>
  <button id="content" data-command="open" disabled></button>
  <dialog><button data-command="close">Close</button><button disabled>Skip</button><input></dialog>
  <input id="source" type="file" hidden><button data-command="choose">Choose</button>
  <button data-command="copy">Copy</button>
  <input id="toggle" type="checkbox" checked><button data-command="uncheck">Uncheck</button>
  <canvas id="surface" style="display:block;height:64px"></canvas>
  <p hidden role="alert">Failed to start</p>
  <script type="module" src="/loom-browser.mjs" data-wasm="/fixture.wasm" data-error="[role=alert]"></script>`;

test('Loom browser host runs a freestanding Silk guest on server markup', {
  skip: !fixture && 'Set LOOM_BROWSER_WASM to the compiled loom/browser_fixture.silk',
}, async context => {
  const {chromium} = createRequire(import.meta.url)('playwright-core');
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM});
  context.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(4000);
  const module = await readFile(new URL('loom-browser.mjs', import.meta.url));
  const wasm = await readFile(fixture);
  const gpuModules = [];
  let agentLoads = 0;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value: {async writeText(value) {
      if (document.body.dataset.copied) throw new Error('denied');
      document.body.dataset.copied = value;
    }}});
  });
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    switch (path) {
      case '/': return route.fulfill({contentType: 'text/html', body: markup});
      case '/loom-browser.mjs': return route.fulfill({contentType: 'text/javascript', body: module});
      case '/fixture.wasm': return route.fulfill({contentType: 'application/wasm', body: wasm});
      case '/agent.mjs':
        agentLoads++;
        return route.fulfill({contentType: 'text/javascript', path: new URL('../../agent.mjs', import.meta.url).pathname});
      case '/gpu/browser/host.mjs': case '/gpu/browser/generated_schema.mjs':
        gpuModules.push(path);
        return route.fulfill({contentType: 'text/javascript', path: new URL(`../../..${path}`, import.meta.url).pathname});
      default: return route.abort();
    }
  });
  await page.goto('https://loom.invalid/?label=%3Cb%3E%E2%98%83%3C%2Fb%3E#view');
  await page.waitForSelector('body[data-frame=once] canvas[data-size=ok]');
  const defaultMotion = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  assert.equal(await page.locator('body').getAttribute('data-motion'), defaultMotion ? 'reduce' : 'no-preference');
  assert.deepEqual(errors, []);
  assert.equal(agentLoads, 0);
  assert.equal(await page.evaluate(() => 'fixtureAgent' in window), false);
  assert.equal(await page.locator('main > #field:first-child:focus').count(), 1);
  assert.equal(await page.locator('aside > #panel > strong').textContent(), 'Panel');
  const gpuGuest = WebAssembly.Module.imports(new WebAssembly.Module(wasm)).some(entry => entry.name === 'wgpuCreateInstance');
  assert.deepEqual(gpuModules, gpuGuest ? ['/gpu/browser/host.mjs', '/gpu/browser/generated_schema.mjs'] : []);
  assert.match(await page.locator('body').getAttribute('data-id'), /^[a-f0-9]{24}$/);
  assert.equal(await page.evaluate(async () => {
    const peer = new BroadcastChannel('chat');
    const reply = new Promise(resolve => {
      peer.onmessage = event => resolve(event.data);
      setTimeout(() => resolve(null), 2000);
    });
    peer.postMessage('héllo 🌎');
    const text = await reply;
    peer.close();
    return text;
  }), 'héllo 🌎');
  assert.equal(await page.locator('body').getAttribute('data-message'), 'héllo 🌎');
  const output = page.locator('output');
  assert.equal(await output.textContent(), '<b>☃</b>');
  assert.equal(await page.locator('#content span').getAttribute('style'), 'left:-2.5%;top:0.025%;width:50%;height:100%;');
  const canvas = page.locator('canvas');
  assert.deepEqual(await canvas.evaluate(node => Array.from(node.getContext('2d').getImageData(0, 0, 2, 1).data)),
    [255, 0, 0, 255, 0, 255, 0, 255]);
  await page.locator('#field').dispatchEvent('keydown', {isComposing: true, shiftKey: true, key: 'A', code: 'KeyA'});
  assert.equal(await page.locator('body').getAttribute('data-key'), null);
  await page.keyboard.press('Shift+A');
  assert.equal(await page.locator('body').getAttribute('data-key'), 'A');
  assert.equal(await page.locator('#field').inputValue(), 'hello');
  await page.locator('#field').fill('héllo 世界');
  assert.equal(await output.textContent(), 'héllo 世界');
  await page.locator('[data-command=copy]').click();
  await page.waitForSelector('body[data-copy=clipboard]');
  assert.equal(await page.locator('body').getAttribute('data-copied'), 'héllo 世界');
  await page.locator('[data-command=copy]').click();
  await page.waitForSelector('body[data-copy=clipboarderror]');
  const toggle = page.locator('#toggle');
  await toggle.click();
  assert.equal(await toggle.isChecked(), true);
  await page.locator('[data-command=uncheck]').click();
  assert.equal(await toggle.isChecked(), false);
  assert.equal(await toggle.getAttribute('checked'), '');
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + 15, bounds.y + 8);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 160, bounds.y + 8);
  await page.mouse.up();
  assert.equal(await canvas.getAttribute('data-captured'), 'yes');
  assert.equal(await canvas.evaluate(node => node.dispatchEvent(new WheelEvent('wheel', {deltaY: 1, cancelable: true}))), false);
  for (const action of ['cancel', 'backdrop', 'close']) {
    await page.locator('#content span').click();
    await page.waitForSelector('dialog[open]');
    if (action === 'cancel') {
      await page.keyboard.press('Shift+Tab');
      await page.waitForSelector('dialog input:focus');
      await page.keyboard.press('Tab');
      await page.waitForSelector('dialog button:focus');
      await page.locator('dialog').evaluate(node => {
        const details = document.createElement('details');
        details.append(document.createElement('summary'), document.createElement('input'));
        node.append(details);
      });
      await page.locator('dialog').click({position: {x: 3, y: 20}});
      await page.keyboard.press('Shift+Tab');
      await page.waitForSelector('dialog summary:focus');
      await page.keyboard.press('Tab');
      await page.waitForSelector('dialog button:focus');
      await page.keyboard.press('Escape');
    }
    if (action === 'backdrop') {
      const dialog = page.locator('dialog');
      await dialog.evaluate(node => {
        node.click();
        for (const isPrimary of [false, true]) {
          node.dispatchEvent(new PointerEvent('pointerdown', {isPrimary, pointerId: 7}));
          node.dispatchEvent(new PointerEvent('click', {pointerId: isPrimary ? 8 : 7}));
        }
      });
      assert.equal(await dialog.isVisible(), true);
      const box = await dialog.boundingBox();
      await page.mouse.move(box.x + 5, box.y + 5);
      await page.mouse.down();
      await page.mouse.move(1, 1);
      await page.mouse.up();
      assert.equal(await dialog.isVisible(), true);
      await dialog.evaluate(node => node.setAttribute('closedby', 'none'));
      await page.mouse.click(1, 1);
      assert.equal(await dialog.isVisible(), true);
      await dialog.evaluate(node => {
        node.removeAttribute('closedby');
        node.addEventListener('cancel', event => event.preventDefault(), {once: true});
      });
      await page.mouse.click(1, 1);
      assert.equal(await dialog.isVisible(), true);
      await page.mouse.click(1, 1);
      assert.equal(await dialog.getAttribute('data-request'), 'backdrop');
    }
    if (action === 'close') await page.locator('[data-command=close]').click();
    await page.waitForSelector('#content:focus');
    if (action !== 'close') assert.equal(await output.textContent(), 'cancel');
  }
  const data = Buffer.from([255, 0, 1, 2]);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', {name: 'Choose', exact: true}).click();
  const download = page.waitForEvent('download');
  await (await chooser).setFiles({name: 'café.bin', mimeType: 'application/octet-stream', buffer: data});
  assert.deepEqual(await readFile(await (await download).path()), data);
  assert.equal(await output.textContent(), 'café.bin');
  assert.equal(await output.getAttribute('data-source'), 'source');
  const dropped = page.waitForEvent('download');
  await canvas.evaluate(node => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array([255, 0, 1, 2])], 'drop.bin'));
    node.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer}));
  });
  assert.equal((await dropped).suggestedFilename(), 'drop.bin');
  assert.equal(await output.getAttribute('data-source'), 'surface');
  await page.locator('#content span').click();
  await page.locator('dialog').evaluate(async dialog => {
    dialog.replaceChildren(document.createElement('input'));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array([255, 0, 1, 2])], 'late.bin'));
    dialog.firstChild.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer}));
    dialog.close();
    dialog.replaceChildren();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.equal(await output.textContent(), 'drop.bin');
  assert.equal(await page.locator('body').getAttribute('data-frame'), 'once');
  for (const reducedMotion of ['reduce', 'no-preference']) {
    await page.emulateMedia({reducedMotion});
    await page.reload();
    await page.waitForSelector('body[data-motion]');
    assert.equal(await page.locator('body').getAttribute('data-motion'), reducedMotion);
  }
  await page.goto('https://loom.invalid/?inspect=1#view');
  await page.waitForFunction(() => !!window.fixtureAgent);
  assert.equal(agentLoads, 1);
  const agent = await page.evaluate(async () => {
    const api = window.fixtureAgent;
    const [field, guarded] = api.snapshot();
    const [entry] = await api.query({text: 'Title'});
    const denied = await api.act({steps: [{ref: guarded.ref, action: 'press'}]});
    const edit = {steps: [{ref: field.ref, action: 'setValue', args: ['Edited']}]};
    const edited = await api.act(edit);
    document.querySelector('main').dataset.agentKey = 'second';
    const stale = await api.act(edit);
    return {methods: Object.getOwnPropertyNames(api).sort(), frozen: Object.isFrozen(api),
      queried: entry.ref === field.ref, edited: edited.ok, denied: denied.error.message, stale: stale.error.message};
  });
  assert.deepEqual(agent.methods, ['act', 'query', 'snapshot']);
  assert.ok(agent.frozen && agent.queried && agent.edited);
  assert.match(agent.denied, /confirmation required/i);
  assert.match(agent.stale, /stale/i);
  assert.equal(await output.textContent(), 'Edited');
  await page.route('**/fixture.wasm', route => route.fulfill({status: 404}));
  await page.reload();
  await page.waitForSelector('[role=alert]');
  assert.deepEqual(errors, []);
});
