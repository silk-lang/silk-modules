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

{
  // Text takes the width layout offers (CSS Sizing 3 §5.1): a flex item
  // shrinks to the line, not to its unwrapped text, and wraps to two lines.
  const host = new JsHost({width:400,height:300});
  const words = slot => host.records.get(slot).text.split(' ').map(w => w.length * 10);
  Object.assign(host.imports, {
    silkui_measure: slot => words(slot).reduce((sum, w) => sum + w + 10),
    silkui_min_content: slot => Math.max(...words(slot)),
    silkui_lines: (slot, size, width) => {
      let lines = 1, line = -10;
      for (const w of words(slot)) {
        if (line > 0 && line + 10 + w > width) { lines++; line = w; } else line += 10 + w;
      }
      return lines;
    },
  });
  await host.load(wasm);
  const ui = host.ui;
  ui.create(1,0);
  ui.root(1);
  ui.style(1,'display:flex;width:120px',0);
  ui.create(2,0);
  ui.append(1,2);
  ui.create(3,1);
  ui.append(2,3);
  ui.setText(3,'aaaa bbbb cccc');
  const size = box => box.slice(2,4).map(v => Math.round(v * 10) / 10);
  let boxes = host.frame();
  assert.deepEqual(boxes[2].slice(0,2),[0,0]);
  assert.deepEqual(size(boxes[2]),[120,38.4]);
  assert.equal(boxes[3][2],120);
  ui.style(1,'display:flex;width:300px',0);
  boxes = host.frame();
  assert.deepEqual(size(boxes[3]),[140,19.2]);
  ui.style(1,'display:flex;width:30px',0);
  boxes = host.frame();
  assert.deepEqual(size(boxes[3]),[40,57.6]);
  host.close();
}

for (const bytes of [[1,1,0,0], [1,1,0,0,0,0,0,0,0,5,1,0,0,0,5,0,0,0,65], [255,0,0,0,0]]) {
  const host = await run();
  for (const byte of bytes) host.calls.byte(byte);
  assert.throws(() => host.frame(), /Silk UI frame failed/);
  host.close();
}
console.log('ui-js-web checks passed');
