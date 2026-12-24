// The @silkui/vite development server against the Silk host. Port of the
// upstream React dev test (packages/react/test/dev.test.js) with the real
// launcher in place of its recording stand-in.
// Usage: node dev-test.mjs <app executable> <prepared js workspace>
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [app, workspace] = process.argv.slice(2).map(p => resolve(p));
const req = name => import(pathToFileURL(join(workspace, 'node_modules', name, ...(
  name === 'vite' ? ['dist/node/index.js'] : []))).href);
const { createServer } = await req('vite');
const silk = (await import(pathToFileURL(join(workspace, 'packages/vite/src/index.js')).href)).default;
const react = (await import(pathToFileURL(join(workspace, 'packages/react/src/vite.js')).href)).default;

const root = mkdtempSync(join(workspace, 'packages/react/test/.silk-dev-'));
cpSync(join(workspace, 'packages/react/test/dev-fixture'), root, { recursive: true });
const script = join(root, 'headless.script');
// The first realm sees the edit in place. The script then waits for text
// that only the reloaded entry renders.
writeFileSync(script, 'wait --text "n=1 A"\nwait --text "n=1 B"\nwait --text "main 2"\n');

const server = await createServer({
  root, configFile: false, logLevel: 'silent', cacheDir: join(root, '.vite'),
  server: { middlewareMode: true, ws: false },
  plugins: [silk({ port: 0 }), react()],
});
let failed = 'timed out';
let child;
try {
  const port = server.config.plugins.find(p => p.name === 'silk:dev').api.listener().address().port;
  child = spawn(app, ['--headless', script, '--dev', String(port)], {
    cwd: resolve(import.meta.dirname, '../node'),
    env: { ...process.env, SILK_UI_HEADLESS_IDS: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '', err = '';
  const ids = {};
  // The Node adapter routes console output to stderr.
  child.stderr.on('data', d => { err += d; onText(d); });
  const exited = new Promise(r => child.on('exit', code => r(code)));
  const lines = [];
  child.stdout.on('data', d => onText(d));
  function onText(d) {
    out += d;
    const parts = out.split('\n');
    out = parts.pop();
    for (const line of parts) {
      if (process.env.SILK_UI_DEV_TRACE || !/^[<>] /.test(line)) console.log(line);
      lines.push(line);
      const label = lines.at(-2);
      if (line.startsWith('#')) ids[label] = line.slice(1);
      if (label === 'n=1 A' && line.startsWith('#')) {
        // An edited component is replaced where it is and keeps its state.
        const file = join(root, 'src/Label.jsx');
        writeFileSync(file, readFileSync(file, 'utf8').replace(' A"', ' B"'));
      }
      if (label === 'n=1 B' && line.startsWith('#')) {
        if (ids['n=1 B'] !== ids['n=1 A']) failed = 'the component was mounted again';
        else if (err.includes('reloaded')) failed = 'a component edit reloaded the realm';
        else {
          failed = 'no full reload';
          writeFileSync(script, 'wait --text "main 2"\n');
          // The entry accepts no update: the host starts a new realm.
          const main = join(root, 'src/main.jsx');
          writeFileSync(main, readFileSync(main, 'utf8')
            .replace('<Label />', '<box><Label /><box>main 2</box></box>'));
        }
      }
      if (line === 'main 2' && err.includes('reloaded')) failed = '';
    }
  }
  const code = await Promise.race([exited, new Promise(r => setTimeout(() => r('timeout'), 90_000).unref())]);
  if (code !== 0 && !failed) failed = 'host exited with ' + code;
} finally {
  child?.kill();
  await server.close();
  rmSync(root, { recursive: true, force: true });
}
if (failed) { console.error('dev server check failed: ' + failed); process.exit(1); }
console.log('dev server: hot replacement and full reload passed');
