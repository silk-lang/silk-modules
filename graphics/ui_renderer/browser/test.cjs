// Run a sample guest in Chromium. Only known-local resources are available.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const wasm = readFileSync(process.argv[2]);
const count = Number(process.argv[3] || 2);
const inputs = process.argv.slice(4).map(f => readFileSync(f));
const root = resolve(__dirname,'../../..');
async function run() {
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM || '/usr/bin/chromium',
    args:['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan'],
  });
  try {
    const page = await browser.newPage();
    page.on('console',m=>console.log(m.text()));
    page.on('pageerror',console.error);
    await page.route('**/*',route=>{
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({ contentType:'text/html',body:'<!DOCTYPE html><title>Vel WebGPU</title>' });
      if (path === '/sample.wasm') return route.fulfill({contentType:'application/wasm',body:wasm});
      if (/^\/input\/\d+$/.test(path)) return route.fulfill({body:inputs[Number(path.slice(7))]});
      if (path !== '/fonts/wasm/runtime.mjs' && path !== '/graphics/ui_renderer/browser/host.mjs' &&
          !/^\/graphics\/ui_renderer\/shaders\/[a-z]+\.wgsl$/.test(path)) return route.abort();
      return route.fulfill({contentType:'text/javascript',body:readFileSync(root+path)});
    });
    await page.goto('http://localhost/');
    await page.evaluate(async ({count,n,renderer})=>{
      const { makeRunner } = await import('/graphics/ui_renderer/browser/host.mjs');
      const inputs = await Promise.all(Array.from({length:n},async (_,i)=>new Uint8Array(await (await fetch('/input/'+i)).arrayBuffer())));
      const runner = await makeRunner('/sample.wasm');
      try {
        const failed = [];
        for (let i=0;i<count;i++) {
          const {width,height,cpu,gpu} = await runner.run(i,30000,inputs);
          if (!cpu || !gpu || cpu.length!==gpu.length || cpu.length!==width*height*4) throw new Error('incomplete readback');
          let sum=0,over=0,max=0,worst=0;
          for (let j=0;j<cpu.length;j++) {
            const diff=Math.abs(cpu[j]-gpu[j]);
            if (diff>max) { max=diff; worst=j>>2; }
            if (diff>8) over++;
            sum+=diff;
          }
          console.log(i,width+'x'+height,'max',max,'over 8',over,'mean',sum/cpu.length,'at',worst%width,Math.floor(worst/width));
          const [peak,share,mean] = renderer ? (i%16===15 ? [1,0,0.1] : [48,0.006,0.5]) : [96,0.002,0.25];
          if (renderer && (width!==240 || height!==180)) throw new Error('unexpected fixture dimensions');
          if (max>peak || over>cpu.length*share || sum>cpu.length*mean) failed.push(i);
        }
        if (failed.length) throw new Error('frame tolerance exceeded at '+failed.join(', '));
      } finally { runner.close(); }
    },{count,n:inputs.length,renderer:process.env.VEL_RENDERER_FIXTURES==='1'});
  } finally { await browser.close(); }
}
run().catch(e=>{ console.error(e); process.exitCode=1; });
