// Adapted from packages/core/test/browser-globals.test.js.
import {createBox,createText,root,nodeById,cssEscape,setErrorHandler} from "@silkui/core";
import "@silkui/core/globals";

function check(actual,expected,label) {
  if (actual!==expected) throw new Error(label+": got "+actual+", expected "+expected);
}
function recordsEqual(list,kinds) {
  check(list.map(r=>r.type).join(","),kinds,"mutation order");
}

const box=document.createElement("div");
document.body.appendChild(box);
check(root(),document.documentElement,"mounted root");
check(nodeById(box.nodeId),box,"node lookup");
check(CSS.escape("-0a"),"-\\30 a","leading digit");
check(cssEscape("x y"),"x\\ y","space");
check(Node.TEXT_NODE,3,"Node constant");
check(box.ELEMENT_NODE,1,"element constant");
check(DocumentFragment.DOCUMENT_FRAGMENT_NODE,11,"fragment constant");
let records=[];
const observer=new MutationObserver(list=>records.push(...list));
observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeOldValue:true,characterData:true});
const text=document.createTextNode("a");
box.appendChild(text);
box.setAttribute("data-x","1");
box.setAttribute("data-x","2");
text.data="b";
box.removeChild(text);
check(records.length,0,"deferred delivery");
queueMicrotask(()=>{
  recordsEqual(records,"childList,attributes,attributes,characterData,childList");
  check(records[0].addedNodes[0],text,"text insertion");
  check(records[2].oldValue,"1","old attribute");
  check(records[3].oldValue,null,"omitted text value");
  check(records[4].removedNodes[0],text,"text removal");
  observer.disconnect();
  box.setAttribute("data-x","3");

  for (const target of [document,document.documentElement]) {
    const whole=new MutationObserver(()=>{ throw Error("records were taken"); });
    whole.observe(target,{childList:true,subtree:true,attributes:true,characterDataOldValue:true});
    const child=createBox();
    document.body.appendChild(child);
    const leaf=createText("a");
    child.appendChild(leaf);
    child.setAttribute("data-y","1");
    leaf.nodeValue="b";
    child.remove();
    const seen=whole.takeRecords();
    recordsEqual(seen,"childList,childList,attributes,characterData,childList");
    check(seen[0].target,document.body,"document subtree");
    check(seen[3].oldValue,"a","old text");
    whole.disconnect();
  }

  const order=[];
  const child=createBox();
  box.appendChild(child);
  const first=new MutationObserver(list=>order.push(["first",list.length,list[0].attributeName,list[0].oldValue].join("/")));
  const second=new MutationObserver(list=>order.push(["second",list.length,list[0].attributeName,list[0].oldValue].join("/")));
  first.observe(box,{subtree:true,attributeFilter:["data-a"]});
  first.observe(child,{attributeOldValue:true,attributeFilter:["data-a"]});
  second.observe(box,{subtree:true,attributeFilter:["data-a","data-b"]});
  child.setAttribute("data-a","1");
  child.setAttribute("data-b","2");
  queueMicrotask(()=>{
    check(records.length,5,"disconnect");
    check(order.join(","),"first/1/data-a/,second/2/data-a/","dedup and order");
    order.length=0;
    first.observe(child,{attributeOldValue:true,attributeFilter:["data-b"]});
    child.setAttribute("data-b","3");
    queueMicrotask(()=>{
      check(order.join(","),"first/1/data-b/2,second/1/data-b/","replaced options");
      first.disconnect();
      second.disconnect();
      const f=document.createDocumentFragment();
      const head=createText("abc");
      f.append(head,createText("last"));
      check(head.parentElement,null,"fragment parent");
      const rest=head.splitText(1);
      check(rest.substringData(0,2),"bc","split sibling");
      const copy=f.cloneNode(true);
      check(copy.textContent,"abclast","fragment clone");
      observer.observe(box,{childList:true});
      box.insertBefore(copy,child);
      check(copy.hasChildNodes(),false,"fragment drained");
      const inserts=observer.takeRecords();
      check(inserts.length,3,"fragment insertion");
      check(inserts[1].previousSibling,box.firstChild,"previous sibling");
      check(inserts[1].nextSibling,child,"next sibling");
      observer.disconnect();
      const panel=document.createElement("div");
      for (const tag of ["button","input","textarea","img","canvas","svg"]) {
        const node=document.createElement(tag);
        node.setAttribute("tabindex","0");
        node.setAttribute("data-slot",tag);
        node.setAttribute("aria-label",tag);
        panel.append(node);
      }
      const path=document.createElementNS("http://www.w3.org/2000/svg","path");
      path.setAttribute("data-icon","x");
      panel.lastChild.appendChild(path);
      const cloned=panel.cloneNode(true);
      for (let i=0;i<cloned.childNodes.length;i++) {
        const node=cloned.childNodes[i];
        check(node.getAttribute("tabindex"),"0","tabindex");
        check(node.getAttribute("data-slot"),panel.childNodes[i].localName,"data attr");
        check(node.getAttribute("aria-label"),panel.childNodes[i].localName,"aria attr");
        check(node.constructor,panel.childNodes[i].constructor,"constructor");
      }
      check(cloned.lastChild.firstChild.getAttribute("data-icon"),"x","svg");
      let failures=0;
      setErrorHandler(()=>failures++);
      const fault=new MutationObserver(()=>{ throw Error("caught error"); });
      fault.observe(box,{attributes:true});
      const notified=[];
      const nested=new MutationObserver(list=>{
        notified.push(list[0].attributeName);
        if (notified.length===1) box.setAttribute("data-next","next");
      });
      nested.observe(box,{attributes:true});
      box.setAttribute("data-first","first");
      queueMicrotask(()=>{
        check(notified.length,1,"no recursive dispatch");
        queueMicrotask(()=>{
          check(notified.join(","),"data-first,data-next","next delivery");
          check(failures,2,"observer errors");
          fault.disconnect();
          nested.disconnect();
          setErrorHandler(null);
          globalThis.mutationsChecked=true;
        });
      });
    });
  });
});
