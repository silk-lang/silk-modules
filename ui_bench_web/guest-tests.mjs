// Replay the same benchmark clicks against one or more Wasm builds. Bound
// mutation traffic and check for heap growth independently of DOM timings.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

function exercise(file) {
  const wasm = new WebAssembly.Module(readFileSync(file));
  let bytes = 0, writes = 0, hash = createHash('sha256');
  const { exports: guest } = new WebAssembly.Instance(wasm,{ dom:{
    measure() { return 0; }, navigate() { throw new Error('unexpected navigation'); },
    apply(at,n) {
      writes++;
      bytes += n;
      if (hash) hash.update(new Uint8Array(guest.memory.buffer,at,n));
    },
  } });
  const t = guest.silk_ui_open();
  const turn = (op,a=0,b=0,c=0) => guest.silk_ui_call(t,op,a,b,c);
  assert.ok(t > 0);
  assert.equal(turn(0,1280,800,0),0);
  function click(target) {
    const at = turn(1,82);
    const buf = Buffer.from(guest.memory.buffer,at,82);
    buf.fill(0);
    buf[0] = 2;
    buf.writeUInt32LE(target,1);
    buf.writeUInt32LE(1,5);
    buf.writeUInt32LE(target,9);
    bytes = writes = 0;
    assert.equal(turn(2,82),0);
    assert.equal(writes,1);
    return bytes;
  }
  const run = click(10);
  assert.ok(run < 80000);
  assert.equal(turn(4,1024,768),0);
  assert.equal(writes,1); // No duplicate insert on resize.
  click(46);
  const select = click(56);
  assert.ok(select < 48);
  const update = click(19);
  assert.ok(update < 5000);
  assert.equal(click(25),26);
  assert.equal(click(39),5);
  click(16);
  click(22);
  const lots = click(13);
  assert.ok(lots < 800000);
  click(13);
  click(46);
  const digest = hash.digest('hex');
  hash = null;
  const heap = guest.silk_ui_heap();
  const times = [];
  for (let j=0; j<11; j++) {
    const start = performance.now();
    for (let i=0; i<1000; i++) click(36+(i%50)*10);
    if (j) times.push(performance.now()-start);
  }
  assert.equal(guest.silk_ui_heap(),heap);
  assert.equal(guest.silk_ui_close(t),0);
  console.log(file,{run,select,update,lots,heap,msPer1000Selects:times.sort((a,b)=>a-b)[5]});
  return digest;
}
const entries = process.argv.slice(2);
if (!entries.length) entries.push('build/wasm/direct/bench-web/dist/bench.wasm');
const results = entries.map(exercise);
for (const digest of results) assert.equal(digest,results[0]);
