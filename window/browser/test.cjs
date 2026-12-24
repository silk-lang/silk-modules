const { withPage } = require('../../gpu/task_browser/runner.cjs');
const fs = require('node:fs');
const path = require('node:path');
async function run() {
  const wasm = fs.readFileSync(process.argv[2]);
  const allowed = new Set(fs.readFileSync(path.join(__dirname, '../bridge/imports.txt'), 'utf8').trim().split(/\s+/));
  const module = new WebAssembly.Module(wasm);
  for (const { module: origin, name, kind } of WebAssembly.Module.imports(module)) {
    if (origin !== 'env' || kind !== 'function' || !allowed.has(name))
      throw new Error('Unexpected WindowHost import '+origin+'.'+name);
  }
  const names = WebAssembly.Module.exports(module).map(e => e.name).sort();
  if (names.join(',') !== 'memory,smoke_main') throw new Error('Unexpected exports '+names);
  return withPage({}, async page => {
    await page.route('**/*', route => {
      const file = new URL(route.request().url()).pathname;
      if (file === '/') return route.fulfill({ contentType:'text/html', body:'<!doctype html><style>body{margin:0}</style><body>' });
      if (file === '/smoke.wasm') return route.fulfill({ contentType:'application/wasm',body:wasm });
      if (!['/window-host.js','/imports.js','/keys.js'].includes(file)) return route.abort();
      return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,file))});
    });
    await page.goto('http://localhost/');
    const code = await page.evaluate(async () => {
      const { WindowHost } = await import('/window-host.js');
      const host = new WindowHost({container:document.body});
      const { instance } = await WebAssembly.instantiateStreaming(fetch('/smoke.wasm'), {env:host.suspendingImports});
      host.attach(instance);
      const rc = await Promise.race([host.promising('smoke_main')(),
        new Promise((_,reject) => setTimeout(() => reject(new Error('Window smoke timed out')),30000))]);
      if (!rc && document.querySelectorAll('canvas').length !== 0) throw new Error('Canvas was retained');
      return rc;
    });
    if (code) throw new Error('window/bridge/smoke.silk failed with code '+code);
    console.log('Window browser smoke passed',process.argv[2]);
  });
}
run().catch(error=>{console.error(error);process.exitCode=1;});
