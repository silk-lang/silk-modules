import { strict as assert } from 'node:assert';
import { createBox,createInput,mount } from '@silkui/core';
import { desktop } from '@silkui/window';

const field=createInput({width:200,height:40});
const button=createBox({width:150,height:64,backgroundColor:'red'});
button.tabIndex=0;
const root=mount(createBox({width:320,height:260},field,button));
field.focus();
const events=[];
button.addEventListener('pointerdown',event=>{
  events.push('down');
  event.preventDefault();
});
button.addEventListener('click',()=>{
  events.push('click');
  button.style.set({backgroundColor:'blue'});
});
field.addEventListener('keydown',event=>events.push(event.key));
field.addEventListener('input',async event=>{
  assert.equal(event.value,'a');
  assert.deepEqual(events,['down','click','a']);
  assert.equal(await navigator.clipboard.readText(),'external');
  assert.equal(desktop.readPixel(60,70),0x0000ffff);
  console.log('External click, focus prevention, keyboard input, X11 clipboard and repaint passed');
  desktop.quit();
});
await navigator.clipboard.writeText('from Node');
requestAnimationFrame(()=>console.log('Ready'));
setTimeout(()=>{if (!events.includes('a')) throw new Error('No external input');},10000).unref();
