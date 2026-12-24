// Bundle the upstream applications unchanged, then drive the Silk tree
// through the public Node host. Node 24, npm, Git and tar are required.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const host = join(root, 'ui_js/node');
const launcher = join(root, 'ui_js/app');
const revision = 'f87d6157f4d38a09894a14c2003acfd984765eb7';
const [silk = 'silk', checkout = resolve(root, '../modules'), mode = 'check'] = process.argv.slice(2);
if (!['check', 'prepare', 'upstream'].includes(mode)) throw new Error('Expected check, prepare or upstream');
const work = join(root, 'build/ui-packages', revision);
const js = join(work, 'js');
mkdirSync(work, {recursive:true});

function run(command, args, cwd, opts = {}) {
  return execFileSync(command, args, {cwd, stdio:'inherit', ...opts});
}

const apps = new Map([
  ['plain-counter', 'wait --text "Clicked 0 times"\nclick --test-id counter\nwait --text "Clicked 1 time"\nclick --test-id counter\nwait --text "Clicked 2 times"'],
  ['react-counter', readFileSync(join(host, 'fixtures/headless.script'), 'utf8')],
  ['foldkit-counter', readFileSync(join(host, 'fixtures/headless.script'), 'utf8')],
  ['browser-globals', 'wait --text "body is an element"\nwait --text "keys 0"'],
  ['text-showcase', 'wait --text "of Words"'],
  ['effect-ui-showcase', 'wait --text Signal'],
  ['prosemirror-editor', 'wait --text "Hello world"\nwait --text "Second paragraph"'],
]);
const bundles = [...apps.keys(), 'three-canvas'];
const entry = name => join(js, 'examples', name, 'dist/app.js');
const prepared = join(work, 'ready');
if (mode === 'prepare' || !existsSync(prepared) || !existsSync(join(js,'node_modules/vite'))) {
  const temp = mkdtempSync(join(work, 'source-'));
  const archive = join(temp, 'js.tar');
  run('git', ['-C', resolve(checkout), 'archive', '-o', archive, revision+':silk-ui/modules',
    'js/package.json', 'js/package-lock.json', 'js/packages', 'js/examples', 'js/bench/package.json',
    'assets/assets/fonts'], root);
  run('tar', ['-xf', archive], work);
  rmSync(temp, {recursive:true});
  run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], js);

  writeFileSync(prepared, revision);
}
if (mode !== 'upstream') {
  const bundle = join(root,'ui_js/packages/bundle.mjs');
  const sheets = new Set(['react-counter','browser-globals','text-showcase','effect-ui-showcase']);
  run('sh', ['ui_js/packages/compiler/build.sh','direct'], root, {env:{...process.env,SILK:silk}});
  run(process.execPath,[join(launcher,'starters.mjs'),bundle,work,revision,checkout],root);
  for (const app of bundles) {
    const dir = join(js,'examples',app);
    run(process.execPath,[bundle],dir);
    if (!existsSync(entry(app)) || existsSync(join(dir,'dist/app.sheet')) ||
        existsSync(join(dir,'dist/app.vcs'))!==sheets.has(app))
      throw new Error('Unexpected Vite output for '+app);
  }
  // The original plugin alone writes a SILKCSS sheet, which the host
  // converts when it loads the bundle.
  run(process.execPath,['--input-type=module','-e',
    "import {build} from 'vite'; await build({build:{outDir:'dist-silk'}});"],join(js,'examples/react-counter'));
  if (!existsSync(join(js,'examples/react-counter/dist-silk/app.sheet')))
    throw new Error('The original plugin wrote no app.sheet');
}
if (mode === 'upstream') run('npm', ['test'], js);
if (mode === 'check') {
  const cache = join(work, 'cache');
  for (const backend of ['direct','llvm']) {
    run(silk, ['build', '--target', 'node', '--backend='+backend, '--cache-dir', cache, '--cfg', 'allocChecks', '-O3'], host);
    for (const target of ['app','native-primes']) {
      run(silk,['build','--target',target,'--backend='+backend,'--cache-dir',cache,'--cfg','allocChecks','-O3'],launcher);
    }
    run(process.execPath,[join(launcher,'watch-test.mjs'),join(cache,'out/app')],root);
    for (const name of ['js','react','foldkit','native']) {
      const binary=join(cache,'out',name==='native' ? 'native-primes' : 'app');
      const script=join(launcher,name==='native' ? 'primes.script' : 'counter.script');
      run(binary,[join(work,'silkui/examples',name,'dist/app.js'),'--headless',script],host,{timeout:60_000});
      console.log(backend, 'starter', name, 'passed');
    }
    run(process.execPath,[join(launcher,'dev-test.mjs'),join(cache,'out/app'),js],root,{timeout:120_000});
    run(join(cache,'out/node'),[join(js,'examples/react-counter/dist-silk/app.js'),'--headless',
      join(host,'fixtures/headless.script')],host,{timeout:60_000});
    console.log(backend, 'react-counter with a SILKCSS sheet passed');
    for (const [name, script] of apps) {
      const fixture = join(work, name+'.script');
      writeFileSync(fixture, script+'\n');
      run(join(cache,'out/node'), [entry(name), '--headless', fixture], host, {timeout:60_000});
      console.log(backend, name, 'passed');
    }
  }
}
