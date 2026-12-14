import {
  createBox, createText, mount, createRange, rangeClientRects, rangeBoundingClientRect, caretPositionFromPoint, elementFromPoint, elementsFromPoint
} from "@silkui/core";

function check(label, actual, expected) {
  if (actual !== expected) throw new Error(label + ": got " + actual + ", want " + expected);
}

const root = mount(createBox({width:"300px",height:"120px",fontSize:"20px"}));
const text = createText("iWide");
root.appendChild(text);
const first = rangeBoundingClientRect(text,0,text,1);
const second = rangeClientRects(text,1,text,2).item(0);
check("different glyph advances", second.width > first.width*2, true);
check("line height", first.height>0, true);
check("adjacent glyphs", Math.abs(second.left-first.right)<0.001, true);
const collapsed = rangeClientRects(text,1,text,1).item(0);
check("caret width",collapsed.width,0);
check("caret at cluster edge",Math.abs(collapsed.x-second.x)<0.001,true);
const hit = caretPositionFromPoint(first.x+first.width*0.9,first.y+first.height/2);
check("caret node",hit.offsetNode,text);
check("nearest glyph boundary",hit.offset,1);
check("caret rectangle",Math.abs(hit.getClientRect().x-collapsed.x)<0.001,true);
const range = createRange();
range.setStart(text,0);
range.setEnd(text,1);
root.style.set({transform:"translateX(10px) scale(2)",transformOrigin:"0 0"});
const transformed = range.getBoundingClientRect();
check("projected width",Math.abs(transformed.width-2*first.width)<0.001,true);
check("projected x",Math.abs(transformed.left-10-2*first.left)<0.001,true);
const projected = caretPositionFromPoint(transformed.left+transformed.width*0.9,transformed.top+transformed.height/2);
check("inverse mapped caret",projected.offset,1);
text.data="Wide";
check("replacing all text collapses the live range",range.collapsed,true);
range.setEnd(text,1);
check("new layout invalidates old clusters",range.getBoundingClientRect().width>transformed.width*2,true);
text.data="A😀B";
check("surrogate split snaps to the previous boundary",
  rangeBoundingClientRect(text,2,text,2).x,rangeBoundingClientRect(text,1,text,1).x);
root.removeChild(text);
check("detached range",range.getClientRects().length,0);
root.style.set({transform:"none",position:"relative"});
const card = {position:"absolute",left:"0px",top:"0px",width:"40px",height:"40px"};
const front = createBox({...card,zIndex:3,transform:"rotate(45deg)",transformOrigin:"50% 50%"});
const back = createBox({...card,zIndex:1});
root.append(front,back);
check("stack order",elementFromPoint(20,20),front);
check("second hit",elementsFromPoint(20,20)[1],back);
check("rotated box excludes corner",elementFromPoint(1,1),back);
front.style.set({pointerEvents:"none"});
check("disabled pointer",elementFromPoint(20,20),back);
const clip = createBox({...card,left:"60px",overflow:"hidden"});
const wide = createBox({...card,width:"80px"});
clip.appendChild(wide);
root.appendChild(clip);
check("inside clip",elementFromPoint(70,20),wide);
check("outside clip",elementFromPoint(110,20),root);
check("outside viewport",elementFromPoint(-1,20),null);
globalThis.rangeGeometryChecked = true;
