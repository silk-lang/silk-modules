// Adapted from packages/core/test/selection.test.js. Simulate a host that
// orders selected stretches visually and reports UTF-16 DOM positions.
import {createBox,createText,mount,getSelection,Selection,Range} from "@silkui/core";

function check(actual,expected,label) {
  if (actual!==expected) throw new Error(label+": got "+actual+", expected "+expected);
}
function fails(fn,name) {
  try { fn(); }
  catch (error) { check(error.name,name,"exception"); return; }
  throw new Error("expected "+name);
}

const hello=createText("Hello world"), second=createText("Second");
const a=createBox(null,hello), b=createBox(null,second);
const root=mount(createBox(null,a,b));
const s=getSelection();
fails(()=>new Selection(),"TypeError");
s.collapse(hello,5);
s.modify("extend","right","word");
check(s.toString()," world","word extension");
s.modify("move","left","character");
check(s.focusOffset,5,"collapse to word start");
s.modify("extend","forward","documentboundary");
check(s.focusNode,second,"document end");
check(s.focusOffset,6,"end offset");
s.removeAllRanges();

const writes=[];
let numbers=[];
let copied="";
__ui.selection=() => numbers.length ? (numbers.length-4)/4 : 0;
__ui.geometry=index => numbers[index];
__ui.selectionText=()=>copied;
__ui.setSelection=(id,i,end,j)=>{
  writes.push([id,i,end,j].join("/"));
  numbers=id ? [id,i,end,j,id,i,end,j] : [];
};
check(s.type,"None","initial selection");
numbers=[hello.nodeId,1,hello.nodeId,4,hello.nodeId,1,hello.nodeId,4];
copied="ell";
const original=s.getRangeAt(0);
check(s.getRangeAt(0),original,"range identity");
check(s.direction,"forward","forward");
check(s.toString(),"ell","selected text");
numbers=[second.nodeId,2,hello.nodeId,4,hello.nodeId,4,hello.nodeId,11,second.nodeId,0,second.nodeId,2];
check(s.direction,"backward","backward");
check(s.rangeCount,2,"reordered stretches");
check(s.getRangeAt(1).endContainer,second,"second stretch");
check(writes.length,0,"reads do not write");
numbers=[];
s.setBaseAndExtent(second,3,hello,2);
check(s.direction,"backward","set direction");
check(writes.pop(),[second.nodeId,3,hello.nodeId,2].join("/"),"flush before read");
s.collapse(hello,5);
queueMicrotask(()=>{
  check(writes.pop(),[hello.nodeId,5,hello.nodeId,5].join("/"),"flush on microtask");
  s.selectAllChildren(a);
  check(s.focusOffset,1,"child count");
  fails(()=>s.collapse(hello,40),"IndexSizeError");
  s.removeAllRanges();
  check(s.rangeCount,0,"empty");
  fails(()=>s.extend(hello,1),"InvalidStateError");
  fails(()=>s.collapseToStart(),"InvalidStateError");
  s.collapse(createText("detached"),0);
  check(s.rangeCount,0,"detached");
  const range=new Range();
  range.setStart(root,1);
  range.setEnd(second,3);
  s.addRange(range);
  check(s.getRangeAt(0),range,"owned range");
  const other=new Range();
  s.addRange(other);
  check(s.getRangeAt(0),range,"second add ignored");
  range.setEnd(second,6);
  check(s.focusOffset,6,"live endpoint");
  root.insertBefore(createBox(),root.firstChild);
  check(s.anchorOffset,2,"anchor moved");
  check(s.containsNode(b),false,"partial");
  check(s.containsNode(b,true),true,"intersects");
  check(s.containsNode(hello),false,"outside");
  const staticRanges=s.getComposedRanges();
  check(staticRanges[0].endOffset,6,"snapshot");
  fails(()=>s.removeRange(other),"NotFoundError");
  s.removeRange(range);
  range.setStart(second,0);
  check(s.rangeCount,0,"removed range inert");

  let starts=0, changes=0;
  a.addEventListener("selectstart",event=>{ starts++; event.preventDefault(); });
  root.addEventListener("selectionchange",event=>{ if (!event.bubbles) changes++; });
  numbers=[hello.nodeId,1,hello.nodeId,1,hello.nodeId,1,hello.nodeId,1];
  __ui.dispatch(27,hello.nodeId,1,0);
  check(starts,1,"start event");
  check(writes.pop(),"0/0/0/0","prevented press");
  __ui.dispatch(27,root.nodeId,0,0);
  check(changes,1,"change event");
  globalThis.liveSelectionChecked=true;
});
