import { createElement, createText, mount, getSelection, queryCommandSupported, queryCommandEnabled,
  queryCommandState, execCommand } from "@silkui/core";
const leaf=createText("Hello world"), p=createElement("p"), box=createElement("div");
p.appendChild(leaf);
box.appendChild(p);
box.contentEditable="true";
mount(box);
const sel=getSelection();
sel.collapse(leaf,5);
const kinds=[];
for(const type of ["beforeinput","input"]) box.addEventListener(type,e=>kinds.push(type+":"+e.inputType));
function check(label,got,want){if(got!==want)throw Error(label+" got "+got+", wanted "+want);}
check("supported",queryCommandSupported("bold"),true);
check("enabled",queryCommandEnabled("inserttext"),true);
check("insert",execCommand("insertText",false,"!"),true);
check("text",leaf.data,"Hello! world");
check("event",kinds.join(","),"beforeinput:insertText,input:insertText");
check("undo",execCommand("undo"),true);
check("undone",leaf.data,"Hello world");
check("redo",execCommand("redo"),true);
check("redone",leaf.data,"Hello! world");
sel.setBaseAndExtent(leaf,0,leaf,5);
check("bold",execCommand("bold"),true);
check("styled",box.firstChild.firstChild.localName,"b");
check("active",queryCommandState("bold"),true);
globalThis.commandsChecked=true;
