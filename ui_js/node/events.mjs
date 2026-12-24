// Exercise Silk's event records and the packed package protocol on one tree.
import assert from 'node:assert/strict';
import { cssHost } from '../web/browser/style.mjs';
const noop = () => {};
const captured = [];
const shell = [];
globalThis.__ui = {
  create:noop, setText:noop, listen:noop, append:noop, root:noop, capture:id=>captured.push(id),
  shell:(call,op,text)=>shell.push({call,op,text})
};
globalThis.__silkUI = cssHost({});
const {createBox,mount,Event,setOuterTargets,registerShortcut,appWindow} = await import('../core.js');
const child = createBox();
const root = mount(createBox({},child));
const log = [];
setOuterTargets({_run(e,capture){ if (e.type==='pointerdown') log.push(capture?'capture':'bubble'); }});
child.addEventListener('pointerdown',e=>{
  assert.equal(e instanceof Event,true);
  assert.equal(globalThis.event,e);
  assert.equal(e.getModifierState('Shift'),true);
  assert.equal(e.buttons,1);
  assert.equal(e.pressure,0.5);
  assert.deepEqual(e.composedPath().slice(0,2),[child,root]);
  child.setPointerCapture(e.pointerId);
  log.push('pointer');
});
child.addEventListener('mousedown',e=>{ log.push('mouse'); e.preventDefault(); });
const mouse = {pointerId:3,pointerType:'mouse',isPrimary:true,button:0,shiftKey:true};
assert.equal(__ui.dispatch(0,child.nodeId,11,12,mouse),true);
__ui.takeError();
assert.equal(child.hasPointerCapture(3),true);
assert.deepEqual(log,['capture','pointer','bubble','mouse']);
assert.equal(globalThis.event,undefined);
child.releasePointerCapture(3);
assert.deepEqual(captured,[child.nodeId,0]);
__ui.dispatch(1,child.nodeId,11,12,mouse);
log.length=0;
const finger=3*256+2*16+64+1;
__ui.dispatch(0,child.nodeId,11,12,finger,0,1);
__ui.dispatch(1,child.nodeId,11,12,finger,0,0);
__ui.dispatch(2,child.nodeId,11,12,finger,0,1);
__ui.takeError();
assert.deepEqual(log,['capture','pointer','bubble','mouse']);
assert.equal(child.hasPointerCapture(3),false);
const registered=registerShortcut('Ctrl+J',()=>log.push('key'));
assert.equal(shell[0].op,3);
__ui.shellAnswer(shell[0].call,1);
assert.equal(await registered,true);
__ui.shellEvent(4,Number(shell[0].text.split('\x1f')[0]));
assert.equal(log.at(-1),'key');
__ui.shellEvent(11,1.25);
assert.equal(appWindow.getZoomFactor(),1.25);

const {createRichInput,OBJECT}=await import('../core.js');
const input=createRichInput();
input.document={text:'hi '+OBJECT+' there',marks:[{start:4,end:10,marks:['bold']}],atoms:[{kind:'mention',label:'Ada'}]};
input.setRangeText('hello',0,2,'end');
assert.deepEqual(input.document.marks,[{start:7,end:13,marks:['bold']}]);
input.insertAtom(6,7,{kind:'mention',label:'Grace'});
assert.equal(input.document.atoms[0].label,'Grace');
assert.equal(input.selectionStart,7);
input.setSelectionRange(7,12);
input.format('bold',false);
assert.deepEqual(input.document.marks,[{start:12,end:13,marks:['bold']}]);
