import { strict as assert } from 'node:assert';
import { createBox,createCanvas,mount,elementFromPoint } from '@silkui/core';
import { desktop } from '@silkui/window';
const canvas=createCanvas(64,64);
const root=mount(createBox({width:'100%',height:'100%',backgroundColor:'#112233'},canvas));
const ctx=canvas.getContext('2d');
ctx.fillStyle='#199acc';
ctx.fillRect(0,0,64,64);
desktop.setTitle("Silk Node X11");
await navigator.clipboard.writeText('héllo');
assert.equal(await navigator.clipboard.readText(),'héllo');
await navigator.clipboard.write([new ClipboardItem({'text/plain':'hello','text/html':'<em>hi</em>'})]);
const [item]=await navigator.clipboard.read();
assert.equal(await (await item.getType('text/html')).text(),'<em>hi</em>');
let ticks=0;
requestAnimationFrame(function tick() {
  ticks++;
  if (ticks>120) throw new Error('No resize');
  if (ticks===2) {
    assert.equal(desktop.readPixel(4,4),0x199accff);
    assert.equal(desktop.readPixel(120,120),0x112233ff);
    assert.equal(root.offsetWidth,1040);
    assert.equal(elementFromPoint(4,4),canvas);
    assert.equal(elementFromPoint(120,120),root);
    canvas.style.set({width:80,height:80});
    assert.equal(canvas.offsetWidth,80);
    desktop.resize(420,260);
  }
  if (innerWidth===420 && ticks>2) {
    assert.equal(innerHeight,260);
    assert.equal(root.offsetWidth,420);
    console.log("Presented box and canvas, read clipboard, resized");
    desktop.requestClose();
    return;
  }
  requestAnimationFrame(tick);
});
