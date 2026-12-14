import { strict as assert } from 'node:assert';
import { snapshot } from '../bridge.mjs';
const ui = globalThis.__ui;
ui.create(0,0);
ui.create(1,0);
ui.attribute(1,'class','test');
ui.append(0,1);
ui.root(0);
const width=()=>snapshot().rows.find(row=>row[0]===1)[5];
const before=width();
const first=ui.compileStyleSheet('@layer layout { .test { width: 43px; height: 7px } }');
ui.styleSheet(0,1,first);
assert.equal(width(),before);
ui.styleSheet(1,1,first);
assert.equal(width(),43);
assert.throws(()=>ui.styleSheet(2,1,'bad'),SyntaxError);
assert.equal(width(),43);
ui.styleSheet(2,1,ui.compileStyleSheet('.test { width: 76px }'));
assert.equal(width(),76);
ui.styleSheet(3,1,'');
assert.equal(width(),before);
// The same parent can have many plain children. A structural rule must
// include the peers and give the second child its own matched declarations.
for (let id=2;id<=4;id++) {
  ui.create(id,0);
  ui.append(0,id);
}
ui.styleSheet(1,2,ui.compileStyleSheet('box { width: 15px } @media (min-width:500px) { box:nth-child(3) { width: 77px } }'));
const widths=()=>snapshot().rows.slice(1).map(row=>row[5]);
assert.deepEqual(widths(),[15,15,77,15]);
ui.styleSheet(2,2,ui.compileStyleSheet('box { width: 18px }'));
ui.style(3,'width:21px',0);
assert.deepEqual(widths(),[18,18,21,18]);
ui.style(3,'height:9px;--test:url("a;b");',0);
assert.deepEqual(snapshot().rows[3].slice(5),[21,9]);
ui.clearStyle(3,0);
assert.deepEqual(widths(),[18,18,18,18]);
