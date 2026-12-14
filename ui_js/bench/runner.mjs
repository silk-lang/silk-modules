import { installRetainedReads } from '../node/retained.mjs';
import { imageRequest } from '../node/bridge.mjs';
import { setImmediate as turn, setTimeout as sleep } from 'node:timers/promises';
import { getHeapStatistics } from 'node:v8';
const mode = process.argv[3];
const quick = process.env.UI_BENCH_QUICK === '1';
const now = () => performance.now();
const memory = () => getHeapStatistics().used_heap_size;
const empty = Buffer.alloc(0);
const started = now();

function frame() {
  const b = imageRequest(130,empty);
  return { apply:Number(b.readBigUInt64LE(0))/1e6, frame:Number(b.readBigUInt64LE(8))/1e6,
    mutations:b.readUInt32LE(16), root:b.readUInt32LE(20) };
}
function hit(x,y) {
  const args = Buffer.allocUnsafe(8);
  args.writeUInt32LE(x);
  args.writeUInt32LE(y,4);
  return imageRequest(131,args).readUInt32LE();
}
function text(value) { return imageRequest(132,Buffer.from(value))[0] === 1; }
function point(x,y,move,click) {
  const id = hit(x,y);
  if (process.env.UI_DEBUG && click) console.error('click target',id);
  if (id === 0xffffffff) return;
  if (move) __ui.dispatch(3,id,x,y,320,0,1);
  if (click) for (const kind of [0,1,2]) __ui.dispatch(kind,id,x,y,320,0,1);
}
function tick(time) {
  __ui.frame(time);
  __ui.observe?.();
}
function install() {
  if (process.env.UI_DEBUG) {
    const attr=__ui.attribute;
    __ui.attribute=(...args)=>{console.error('attribute',...args); return attr(...args);};
  }
  installRetainedReads();
  if (mode==='xbench') installClock();
  if (mode === 'headless') { globalThis.innerWidth=400; globalThis.innerHeight=300; }
  if (mode === 'frames') { globalThis.devicePixelRatio=2; __ui.scale=()=>2; }
  if (mode==='restyle') {
    globalThis.innerWidth=1280;
    globalThis.innerHeight=800;
    globalThis.__bench = { frame, quick, args:process.argv.slice(3),
      snapshot:full=>imageRequest(full?134:133,empty),
      hover:id=>{const b=Buffer.alloc(4);b.writeUInt32LE(id);imageRequest(135,b);}
    };
  }
  if (mode === 'computed') {
    globalThis.innerWidth=800;
    globalThis.innerHeight=600;
    globalThis.__bench = { frame, quick };
    __ui.now=now;
  }
}

async function headless() {
  const wait = ms => quick ? turn() : sleep(ms);
  console.error('bench: first frame');
  console.error('bench: first frame took '+(now()-started)+' ms in process');
  console.error('bench: first frame javascript memory '+memory()+' bytes');
  await wait(8000);
  for (let k=1; k<=11; k++) {
    const rows = k===11;
    const before = now();
    const m0 = memory();
    point(rows ? 290 : 110,50,false,true);
    await turn();
    const dispatched = now();
    const m1 = memory();
    const metrics = frame();
    const elapsed = now()-before;
    const m2 = memory();
    const label = rows ? 'Row 999 of 1000' : 'Clicked '+k+' times';
    if (!text(label)) throw new Error('Missing retained label '+label);
    if (rows) {
      console.error('bench: memory bytes before='+m0+' input='+m1+' frame='+m2);
      console.error('bench: split js='+(dispatched-before)+' apply='+metrics.apply+' frame='+metrics.frame+' ms');
    }
    console.error(rows ? 'bench: rows 1000' : 'bench: click '+k);
    console.error('bench: '+(rows?'rows':'click')+' took '+elapsed+' ms in process');
    if (!rows) await wait(k===10?1650:150);
  }
  console.error('bench: rows javascript memory '+memory()+' bytes');
  if (globalThis.gc) {
    globalThis.gc();
    console.error('bench: rows, after a collection javascript memory '+memory()+' bytes');
  }
  await wait(3000);
}

async function phases() {
  const counter = quick && text("CLICK ANYWHERE");
  const epoch = now();
  tick(epoch+500); frame();
  let time=epoch+1000;
  const n = quick ? 12 : 120;
  for (const name of ['idle','pointer','clicks']) {
    let js=0, apply=0, layout=0, worst=0, mutations=0, total=0;
    for (let i=0;i<n;i++) {
      const start = now();
      if (name!=='idle') point(200+i*5,300+(i%40)*4,true,name==='clicks' && i%10===0);
      tick(time);
      await turn();
      const ticked=now();
      const stats = frame();
      const elapsed=now()-start;
      if (counter && name==='clicks' && i===0 && !text("CLICKED")) throw new Error('Click failed');
      total+=elapsed;
      js+=ticked-start;
      apply+=stats.apply;
      layout+=stats.frame;
      mutations+=stats.mutations;
      worst=Math.max(worst,elapsed);
      time+=1000/60;
    }
    console.error('frames: '+name+' js='+js/n+' apply='+apply/n+' frame='+layout/n+' total='+total/n+
      ' worst='+worst+' ms, '+Math.floor(mutations/n)+' mutations a frame');
  }
}

// xbench's windowless clock advances by 1/120 s per turn. Its explicit
// idle steps and marks use timers. Promise jobs, React's scheduler and
// image decoding still run on the real Node event loop.
let done=false, clock=0;
const timers=new Map();
function installClock() {
  let seq=0;
  globalThis.setTimeout=(fn,ms,...args)=>{
    timers.set(++seq,{fn,args,due:clock+Math.max(0,Number(ms)||0)});
    return seq;
  };
  globalThis.clearTimeout=id=>timers.delete(id);
  const log=console.log;
  console.log=(...values)=>{
    log(...values);
    if (values[0]==='XB done') done=true;
  };
}

async function xbench() {
  for (let i=1;i<=36000;i++) {
    clock=i*1000/120;
    for (const [id,timer] of [...timers]) {
      if (timer.due<=clock && timers.delete(id)) timer.fn(...timer.args);
    }
    tick(clock);
    await turn();
    frame();
    if (done) return;
  }
  throw Error('Missing XB done after 300 simulated seconds');
}

async function run() {
  await turn();
  let status = frame();
  for (let i=0;status.root===0xffffffff && i<60;i++) {
    await sleep(16);
    tick(i*16);
    status=frame();
  }
  if (status.root===0xffffffff) throw new Error('Bundle did not mount a tree');
  if (mode==='headless') await headless();
  else if (mode==='frames') await phases();
  else if (mode==='xbench') await xbench();
  else await __bench.measure(status);
}
globalThis.__desktopAdapter = { install, poll() {}, run };
await import('../node/runner.mjs');
process.exit(process.exitCode ?? 0);
