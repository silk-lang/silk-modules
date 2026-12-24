// Regression test for stamp reloads. Run the second entry in a fresh
// process so stale module caches or a reused tree make the check fail.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { strict as assert } from 'node:assert';

const dir=mkdtempSync(join(tmpdir(),'silk-ui-watch-'));
try {
  const bundle=join(dir,'app.js');
  const stamp=bundle+'.stamp';
  writeFileSync(stamp,'first');
  writeFileSync(bundle,`
    import { writeFileSync } from 'node:fs';
    globalThis.loaded=true;
    __ui.create(0,0);
    __ui.root(0);
    __ui.flush();
    const next="if (globalThis.loaded) throw new Error('stale realm');__ui.create(0,0);__ui.root(0);__ui.flush();console.log('reloaded');process.exit(0);";
    writeFileSync(${JSON.stringify(bundle)},next);
    writeFileSync(${JSON.stringify(stamp)},'second');
  `);
  const result=spawnSync(resolve(process.argv[2]),['--watch',bundle,'--no-window'],{
    cwd:new URL('../node/',import.meta.url),timeout:10_000,encoding:'utf8',stdio:['ignore','pipe','pipe'],
  });
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stderr,/reloaded/);
} finally { rmSync(dir,{recursive:true}); }
