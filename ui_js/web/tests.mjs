// Real Wasm + real application scripts, with no browser or npm dependency.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { JsHost } from './browser/js-host.js';

const wasm = new WebAssembly.Module(readFileSync(process.argv[2]));
const run = async options => new JsHost({width:400,height:300,...options}).load(wasm);
registerHooks({resolve(specifier, context, next) {
  if (specifier === '@silkui/core') return {shortCircuit:true,url:new URL('../core.js',import.meta.url).href};
  return next(specifier,context);
}});

{
  const host = await run();
  await import('../examples/counter.js');
  const boxes = host.frame();
  assert.deepEqual(boxes[3].slice(0,4),[0,30,180,70]);
  assert.equal(host.guest.focused(),2);
  assert.equal(host.pointer(0,90,60),true);
  assert.equal(globalThis.lastPoint,'90,60');
  assert.equal(host.guest.focused(),2);
  host.pointer(1,90,60);
  host.frame();
  assert.equal(host.nodes.get(4).text,'Clicked 1');
  globalThis.keepFocus = false;
  host.pointer(0,90,60);
  assert.equal(host.guest.focused(),3);
  host.close();
}

{
  const host = await run();
  await import('../examples/app.js');
  host.frame();
  assert.equal(host.guest.focused(),2);
  assert.equal(host.pointer(0,90,60),true);
  host.pointer(1,90,60);
  await Promise.resolve();
  host.frame();
  assert.deepEqual(globalThis.log, ['root capture 1','button 90,60 true','root bubble 3']);
  assert.equal(host.nodes.get(4).text,'Clicked 1');
  assert.equal(globalThis.app.button.offsetWidth,180);
  host.key(false,{key:'a'});
  assert.equal(globalThis.lastKey,'a');
  assert.equal(globalThis.typed,'a|insertText|a');
  host.key(false,{key:'é'});
  host.key(false,{key:'Backspace'});
  host.frame();
  assert.equal(host.nodes.get(2).text,'a');
  host.close();
}
{
  const host = await run();
  const ui = host.ui;
  ui.create(1,0);
  ui.root(1);
  ui.create(2,1);
  ui.append(1,2);
  ui.setText(2,'héllo');
  ui.attribute(1,'role','nope button');
  ui.attribute(1,'tabIndex',3);
  ui.attribute(2,'role','nothing');
  ui.keyframe(0,'opacity: 0');
  ui.keyframes('fade');
  ui.attribute(1,'class','panel');
  ui.style(1,'width:120px;height:40px',0);
  assert.deepEqual(host.frame()[1].slice(0,4),[0,0,120,40]);
  assert.equal(host.nodes.get(2).text,'héllo');
  assert.equal(host.guest.tabIndex(host.slot(1)),3);
  assert.deepEqual(host.unknownRoles,['nothing']);
  assert.equal(host.pendingFrames.length,0);
  assert.equal(host.keyframes.get('fade')[0].declarations.opacity,'0');
  ui.clearStyle(1,0);
  host.setCSS('.panel {width:123px; height:41px; color:red}');
  assert.deepEqual(host.frame()[1].slice(0,4),[0,0,123,41]);
  assert.equal(host.nodes.get(1).color,'red');
  host.setCSS('');
  assert.equal(host.frame()[1][2],400);
  ui.create(3,5);
  ui.append(1,3);
  host.calls.op(33,host.slot(3));
  host.calls.u32(7);
  host.calls.u32(640);
  host.calls.u32(400);
  host.calls.byte(1);
  assert.deepEqual(host.frame()[3].slice(2,4),[640,400]);
  const surface = host.nodes.get(3).surfaceInfo;
  assert.deepEqual(surface,{surface:7,width:640,height:400,opaque:true});
  host.calls.op(34,host.slot(3));
  assert.equal(host.frame()[3][3],400);
  assert.equal(host.nodes.get(3).surfaceInfo,surface);
  const bytes = ui.memoryUsage();
  const text = 'x'.repeat(256 * 1024);
  for (let i=0;i<20;i++) {
    ui.setText(2,text);
    host.frame();
  }
  assert.equal(ui.memoryUsage(),bytes);
  host.setCSS('.panel {width:128px}');
  assert.equal(host.frame()[1][2],128);
  for (let i=4;i<4200;i++) {
    ui.create(i,0);
    ui.destroy(i);
  }
  assert.equal(host.frame()[1][2],128);
  host.close();
}

for (const bytes of [[1,1,0,0], [1,1,0,0,0,0,0,0,0,5,1,0,0,0,5,0,0,0,65], [255,0,0,0,0]]) {
  const host = await run();
  for (const byte of bytes) host.calls.byte(byte);
  assert.throws(() => host.frame(), /Vel UI frame failed/);
  host.close();
}
console.log('ui-js-web checks passed');
