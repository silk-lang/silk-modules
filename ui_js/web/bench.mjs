// Fixed geometry, changing only paint. Times include encoding mutations,
// the Wasm guest, and importing every draw into JS. No rasterization.
import { readFileSync } from 'node:fs';
import { JsHost } from './browser/js-host.js';

for (const path of process.argv.slice(2)) {
  const host = await new JsHost({width:1024,height:768}).load(readFileSync(path));
  const ui = host.ui;
  ui.create(1,0);
  ui.root(1);
  const items = 512;
  const styles = [];
  for (let i=0;i<items;i++) {
    ui.create(i+2,0);
    ui.append(1,i+2);
    styles[i] = 'position:absolute;width:3px;height:3px;left:' + (i*3%1024) + 'px;top:' + (i%768) + 'px';
    ui.style(i+2,styles[i],0);
  }
  host.frame();
  const elapsed = [];
  for (let f=0;f<25;f++) {
    const start = performance.now();
    for (let i=0;i<items;i++) ui.style(i+2,styles[i]+';opacity:'+f/25,0);
    host.frame();
    if (f >= 5) elapsed.push(performance.now()-start);
  }
  elapsed.sort((a,b) => a-b);
  console.log(path, items, 'nodes, median', ((elapsed[9]+elapsed[10])/2).toFixed(2), 'ms/frame');
  host.close();
}
