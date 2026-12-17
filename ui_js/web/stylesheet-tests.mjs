// Port of ui-js-web's stylesheet mutation tests with actual VCS1 output.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strict as assert } from 'node:assert';
import { compileStylesheet } from '../packages/compiler/compiler.mjs';
import { JsHost } from './browser/js-host.js';

const host = await new JsHost({width:400,height:300}).load(readFileSync(process.argv[2]));
const ui = host.ui;
ui.create(1,0);
ui.root(1);
ui.attribute(1,'class','parent');
ui.create(2,0);
ui.create(3,0);
ui.attribute(3,'data-state','active');
ui.append(1,2);
ui.append(1,3);
const active = compileStylesheet('.parent > [data-state=active]:nth-child(2) { width: 123px; height: 45px; color: red }').bytes;
assert.throws(() => ui.styleSheet(0,0,active.subarray(0,active.length-1)),SyntaxError);
ui.styleSheet(0,0,active);
ui.styleSheet(1,42,active);
assert.deepEqual(host.frame()[3].slice(2,4),[123,45]);
assert.equal(host.nodes.get(3).color,'red');
assert.throws(() => ui.styleSheet(2,42,active.subarray(0,active.length-1)),SyntaxError);
assert.equal(host.frame()[3][2],123);
ui.insertBefore(1,3,2);
assert.notEqual(host.frame()[3][2],123);
ui.append(1,3);
assert.equal(host.frame()[3][2],123);
ui.attribute(3,'data-state','other');
assert.notEqual(host.frame()[3][2],123);
const updated = compileStylesheet('[data-state=other]{width:89px}').bytes;
ui.styleSheet(2,42,Buffer.from(updated).toString('base64'));
assert.equal(host.frame()[3][2],89);
ui.create(4,1);
ui.append(1,4);
for (let i=0;i<10;i++) {
  ui.setText(4,'x'.repeat(262144));
  assert.equal(host.frame()[3][2],89);
}
ui.styleSheet(3,42,'');
assert.notEqual(host.frame()[3][2],89);
// A sheet from the original Silk compiler (SILKCSS v9) converts in the guest.
const legacy = readFileSync(new URL('../examples/html.sheet', import.meta.url));
ui.styleSheet(0,0,legacy);
assert.throws(() => ui.styleSheet(0,0,legacy.subarray(0,legacy.length>>1)),SyntaxError);
ui.styleSheet(1,43,legacy.toString('base64'));
ui.styleSheet(3,43,'');
// With the pinned npm workspace (second argument), compare a rule compiled
// by the upstream compiler.wasm with the VCS1 result above.
if (process.argv[3]) {
  const upstream = await import(pathToFileURL(resolve(process.argv[3], 'packages/vite/src/compiler.js')));
  const silk = upstream.compileStylesheet('[data-state=other]{width:71px}').bytes;
  assert.equal(Buffer.from(silk.subarray(0,8)).toString('latin1'),'SILKCSS\0');
  ui.styleSheet(1,44,silk);
  assert.equal(host.frame()[3][2],71);
  ui.styleSheet(3,44,'');
}
host.close();

// Exercise the high-level adoption API with the same real Wasm decoder.
const adopted = await new JsHost({width:400,height:300}).load(readFileSync(process.argv[2]));
const {createBox,mount,updateStyleSheet,CSSStyleSheet} = await import('../core.js');
const root = createBox(), item = createBox();
item.setAttribute('data-state','other');
root.appendChild(item);
const sheet = CSSStyleSheet.fromCompiled(updated);
const width = () => adopted.frame()[item.nodeId][2];
updateStyleSheet('app.css',compileStylesheet('[data-state=other]{width:65px}').bytes);
root.adoptedStyleSheets=[sheet,sheet];
mount(root);
assert.equal(width(),89);
sheet.disabled=true;
assert.equal(width(),65);
sheet.disabled=false;
assert.equal(width(),89);
sheet.replaceCompiled(compileStylesheet('[data-state=other]{width:77px}').bytes);
assert.equal(width(),77);
root.adoptedStyleSheets.length=0;
assert.equal(width(),65);
updateStyleSheet('app.css',null);
assert.notEqual(width(),65);
adopted.close();
console.log('Compiled stylesheet checks passed');
