import {
  createBox,createText,createRange,createDocumentFragment,mount,
  AbstractRange,StaticRange,Range,getSelection
} from "@silkui/core";

function check(actual,expected,label) {
  if (actual!==expected) throw new Error(label+": got "+actual+", expected "+expected);
}
function fails(fn,name) {
  try { fn(); }
  catch (error) { check(error.name,name,"exception"); return; }
  throw new Error("expected "+name);
}

const left=createText("abc"), right=createText("xyz");
const block=createBox(null,left), last=createBox(null,right);
const parent=mount(createBox(null,block,last));
const fixed=new StaticRange({startContainer:left,startOffset:5,endContainer:parent,endOffset:0});
check(fixed.startOffset,5,"unchecked static offset");
check(fixed.collapsed,false,"static endpoints");
fails(()=>new StaticRange({startContainer:parent,startOffset:0,endContainer:parent}),"TypeError");
fails(()=>new AbstractRange(),"TypeError");
const range=createRange();
check(range.START_TO_END,1,"comparison constant");
check(range instanceof Range,true,"range constructor");
check(range instanceof AbstractRange,true,"range base");
range.setStart(left,1);
range.setEnd(right,2);
check(range.commonAncestorContainer,parent,"common ancestor");
check(range.toString(),"bcxy","text contents");
check(range.comparePoint(right,1),0,"inside");
check(range.comparePoint(left,0),-1,"before");
check(range.comparePoint(right,3),1,"after");
check(range.intersectsNode(last),true,"intersects");
check(range.isPointInRange(left,2),true,"inside text");
check(range.isPointInRange(createText("far"),1),false,"other tree");
fails(()=>range.setEnd(left,4),"IndexSizeError");
fails(()=>range.comparePoint(createText("q"),0),"WrongDocumentError");
fails(()=>range.surroundContents(createBox()),"InvalidStateError");
const clone=range.cloneRange();
check(clone.compareBoundaryPoints(Range.END_TO_END,range),0,"cloned end");
check(range.cloneContents().textContent,"bcxy","cloned contents");
const extracted=range.extractContents();
check(extracted.textContent,"bcxy","extracted text");
check(extracted.childNodes.length,2,"partial ancestors");
check(parent.textContent,"az","left behind");
check(range.collapsed,true,"extract collapses");
check(range.startContainer,parent,"extract parent");
check(range.startOffset,1,"extract offset");
check(clone.toString(),"","clone stays live");
range.insertNode(extracted);
check(extracted.hasChildNodes(),false,"fragment consumed");
check(range.toString(),"bcxy","inserted range");
range.deleteContents();
check(parent.textContent,"az","deleted contents");
range.selectNode(block);
const wrap=createBox();
range.surroundContents(wrap);
check(wrap.firstChild,block,"wrapped");
check(range.startContainer,parent,"wrapper selected");

const text=createText("abcd");
const box=createBox(null,text);
parent.appendChild(box);
range.setStart(text,1);
range.setEnd(text,3);
text.insertData(0,"!");
check(range.startOffset,2,"insert shifts start");
const rest=text.splitText(3);
check(range.endContainer,rest,"moved end");
check(range.endOffset,1,"moved offset");
check(range.toString(),"bc","split text");
box.normalize();
check(range.endContainer,text,"joined end");
check(range.endOffset,4,"joined offset");
check(range.toString(),"bc","normalized contents");
text.replaceData(1,3,"Q");
check(range.collapsed,true,"replaced offsets collapse");
check(range.startOffset,1,"replacement start");
box.remove();
check(range.startContainer,parent,"detached subtree");
check(range.startOffset,parent.childNodes.length,"detached position");
check(fixed.startOffset,5,"static offsets unchanged");
const fragment=createDocumentFragment();
fragment.append("x","y");
range.selectNodeContents(fragment);
check(range.toString(),"xy","detached fragment");
range.setStartAfter(fragment.firstChild);
check(range.toString(),"y","after first");
getSelection().setBaseAndExtent(right,1,left,0);
check(getSelection().getRangeAt(0).toString(),"az","backward selection");
globalThis.rangesChecked=true;
