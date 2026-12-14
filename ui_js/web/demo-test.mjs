import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { JsHost } from './browser/js-host.js';
registerHooks({resolve(specifier, context, next) {
  if (specifier === '@silkui/core') return {shortCircuit:true,url:new URL('../core.js',import.meta.url).href};
  return next(specifier,context);
}});
const host = await new JsHost({width:1024,height:768}).load(readFileSync(process.argv[2]));
let tick;
globalThis.requestAnimationFrame = fn => { tick = fn; };
await import('../examples/demo.js');

const boxes = host.frame();
assert.deepEqual(boxes[host.root].slice(0,4),[0,0,1024,768]);
assert.ok(host.nodes.size >= 1000);
host.pointer(0,512,384);
host.pointer(1,512,384);
for(let i=0;i<5;i++) {
  tick(performance.now());
  assert.ok(host.calls.length > 0);
  host.frame();
}
console.log('ui-js-web demo passed');
host.close();
