// Optional DOM globals. Register @silkui/core/globals only for applications
// which mount a document, leaving ordinary core and worker realms untouched.
import { Event as CoreEvent, setOuterTargets, InputEvent, CompositionEvent, execCommand, queryCommandSupported, queryCommandEnabled,
         queryCommandIndeterm, queryCommandState, queryCommandValue, StaticRange, AbstractRange, MutationObserver, DocumentFragment, Text, Image, createDocumentFragment, createSvgElement,
         Input, FormElement, SelectElement, OptionElement, OptGroupElement, ButtonElement,
         FieldSetElement, LabelElement, ProgressElement, MeterElement, OutputElement, ValidityState,
         Node, StyleElement, createElement, createText, createRange, activeElement, findById,
         mount, CSSStyleDeclaration, getSelection, elementFromPoint, elementsFromPoint, caretPositionFromPoint } from "@silkui/core";

for (const name of ("display position flex-direction flex-wrap flex align-items align-self justify-content gap " +
    "color font font-size line-height font-weight font-style white-space text-align background background-color " +
    "width height min-width min-height max-width max-height top right bottom left margin padding border " +
    "border-radius box-sizing transform overflow opacity visibility cursor z-index").split(" ")) {
  const part = name.split("-");
  const key = part[0] + part.slice(1).map(s => s[0].toUpperCase()+s.slice(1)).join("");
  Object.defineProperty(CSSStyleDeclaration.prototype,key,{
    get() { return this.getPropertyValue(name); },
    set(value) { this.setProperty(name,value); }, configurable: true
  });
}
const html = createElement("html");
const head = createElement("head");
head.style.set({display:"none"});
html.appendChild(head);
const body = createElement("body");
html._rootTarget = body._rootTarget = true;
html.appendChild(body);
mount(html);
const customTags=new Map(),customClasses=new Map(),customWaits=new Map();
let customWatcher;
function domError(name,message) { const error=new Error(message); error.name=name; return error; }
function watchCustom(node, Class) {
  customWatcher ??= new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        const node = record.target;
        node.attributeChangedCallback?.(record.attributeName, record.oldValue, node.getAttribute(record.attributeName));
        continue;
      }
      for (const added of record.addedNodes) forCustom(added, (node) => node.isConnected && connect(node, true));
      for (const removed of record.removedNodes) forCustom(removed, (node) => !node.isConnected && connect(node, false));
    }
  });
  customWatcher.observe(html, { childList: true, subtree: true });
  const observed = Class.observedAttributes;
  if (Array.isArray(observed) && observed.length && typeof node.attributeChangedCallback === "function") {
    customWatcher.observe(node, { attributes: true, attributeOldValue: true, attributeFilter: observed.map(String) });
  }
}
const connected = new WeakMap();
function connect(node, on) {
  if (on === connected.has(node)) return;
  if (on) { connected.set(node,true); node.connectedCallback?.(); } else { connected.delete(node); node.disconnectedCallback?.(); }
}
function forCustom(node, run) {
  if (node == null || node.nodeType !== 1) return;
  if (customClasses.has(node.constructor)) run(node);
  for (const child of node.childNodes ?? []) forCustom(child, run);
}
const customElements = {
  define(name, Class, _options) {
    name = String(name);
    if (!/^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(name)) throw domError("SyntaxError", "'" + name + "' is not a valid custom element name");
    if (customTags.has(name)) throw domError("NotSupportedError", "'" + name + "' is already defined");
    customTags.set(name, Class);
    customClasses.set(Class, name);
    customWaits.get(name)?.resolve(Class);
  },
  get: (name) => customTags.get(String(name)),
  getName: (Class) => customClasses.get(Class) ?? null,
  whenDefined(name) {
    name = String(name);
    if (customTags.has(name)) return Promise.resolve(customTags.get(name));
    let wait = customWaits.get(name);
    if (!wait) {
      let resolve;
      const promise = new Promise((done) => { resolve = done; });
      customWaits.set(name, wait = { promise, resolve });
    }
    return wait.promise;
  },
  upgrade(element) {
    const Class=customTags.get(element.localName);
    if (Class && !(element instanceof Class)) {
      Object.setPrototypeOf(element,Class.prototype);
      watchCustom(element,Class);
      if (element.isConnected) connect(element,true);
    }
    for (const child of element.children ?? []) customElements.upgrade(child);
  },
};
class HTMLElement extends Node {
  constructor() {
    const tag=customClasses.get(new.target);
    if (!tag) throw new TypeError("Illegal constructor");
    super(0,tag);
    watchCustom(this,new.target);
  }
}
globalThis.HTMLElement=HTMLElement;
globalThis.customElements=customElements;
globalThis.HTMLHeadingElement=class HTMLHeadingElement extends HTMLElement {};
if (typeof Symbol.hasInstance==="symbol") {
  Object.defineProperty(HTMLElement,Symbol.hasInstance,{value(value){
    return this===HTMLElement ? value?.nodeType===1 && !value._svg : this.prototype.isPrototypeOf(value);
  }});
  Object.defineProperty(HTMLHeadingElement,Symbol.hasInstance,{value:value=>/^h[1-6]$/.test(value?.localName)});
}
const metrics = { width: 0, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0, fontBoundingBoxAscent: 0, fontBoundingBoxDescent: 0 };
const pixels = (width = 1, height = 1) => ({ width, height, data: new Uint8ClampedArray(Math.max(0, width * height * 4)) });
const inert = new Proxy({
  measureText: () => ({ ...metrics }),
  getImageData: (_x, _y, width, height) => pixels(width, height),
  createImageData: (width, height) => pixels(width, height),
  getLineDash: () => [],
  isPointInPath: () => false,
  isPointInStroke: () => false,
}, { get: (target, name) => (name in target ? target[name] : () => {}), set: (target, name, value) => { target[name] = value; return true; } });

function create(tag, options) {
  tag=String(tag).toLowerCase();
  const Class=customTags.get(tag);
  if (Class) return new Class();
  const element = createElement(tag, options);
  if (tag==="canvas") {
    const context=element.getContext;
    element.getContext=function(type,...rest) {
      return context.call(this,type,...rest) ?? (type==="2d" ? inert : null);
    };
  }
  if (element.localName === "dialog") {
    element.style.display = "none";
    element.open = false;
    element.returnValue="";
    element.show = () => {
      element.open=true;
      element.setAttribute("open","");
      element.style.display="block";
    };
    element.showModal = () => {
      element._modal=true;
      element.open = true;
      element.setAttribute("open","");
      element.style.display = "block";
      element.setAttribute("focusTrap","");
    };
    element.close = value => {
      if (!element.open) return;
      if (value!==undefined) element.returnValue=String(value);
      element._modal=false;
      queueMicrotask(()=>element.dispatchEvent(new Event("close")));
      element.open = false;
      element.removeAttribute("open");
      element.removeAttribute("focusTrap");
      element.style.display = "none";
    };
  }
  return element;
}
const doc = {
  documentElement: html, head, body, readyState:"complete", nodeType: 9, createElement: create,
  createDocumentFragment, execCommand, queryCommandSupported, queryCommandEnabled,
  queryCommandIndeterm, queryCommandState, queryCommandValue,
  createElementNS(namespace,tag) {
    return namespace==="http://www.w3.org/2000/svg" ? createSvgElement(tag) : create(tag);
  },
  createTextNode: createText, createRange, getSelection, elementFromPoint, elementsFromPoint, caretPositionFromPoint,
  get adoptedStyleSheets() { return html.adoptedStyleSheets; },
  set adoptedStyleSheets(value) { html.adoptedStyleSheets = value; },
  get activeElement() { return activeElement() || body; },
  getElementById(id) { return findById(html,String(id)); },
  querySelector(selector) { return html.matches(selector) ? html : html.querySelector(selector); },
  querySelectorAll(selector) { return html.querySelectorAll(selector); },
};
globalThis.window = globalThis;
globalThis.document = doc;
globalThis.Node = Node;
globalThis.InputEvent=InputEvent;
globalThis.CompositionEvent=CompositionEvent;
globalThis.Element = Node;
globalThis.Text = Text;
globalThis.DocumentFragment = DocumentFragment;
globalThis.StaticRange = StaticRange;
globalThis.AbstractRange = AbstractRange;
globalThis.MutationObserver = MutationObserver;
globalThis.HTMLStyleElement = StyleElement;
globalThis.HTMLImageElement = Image;
for (const [name,n] of [["ELEMENT_NODE",1],["TEXT_NODE",3],["COMMENT_NODE",8],["DOCUMENT_NODE",9],["DOCUMENT_FRAGMENT_NODE",11]]) {
  Object.defineProperty(Node,name,{value:n});
  Object.defineProperty(Node.prototype,name,{value:n});
}
globalThis.HTMLInputElement=Input;
globalThis.HTMLTextAreaElement=Input;
globalThis.HTMLFormElement=FormElement;
globalThis.HTMLSelectElement=SelectElement;
globalThis.HTMLOptionElement=OptionElement;
globalThis.HTMLOptGroupElement=OptGroupElement;
globalThis.HTMLButtonElement=ButtonElement;
globalThis.HTMLFieldSetElement=FieldSetElement;
globalThis.HTMLLabelElement=LabelElement;
globalThis.HTMLProgressElement=ProgressElement;
globalThis.HTMLMeterElement=MeterElement;
globalThis.HTMLOutputElement=OutputElement;
globalThis.HTMLDialogElement=class HTMLDialogElement extends HTMLElement {};
globalThis.ToggleEvent ??= class ToggleEvent extends Event {
  constructor(type,init={}) { super(type,init); this.oldState=init.oldState??""; this.newState=init.newState??""; }
};
for (let index=0; index<256; index++) {
  Object.defineProperty(CSSStyleDeclaration.prototype,index,{
    configurable:true,get(){return this.item(index)||undefined;}
  });
}
globalThis.ValidityState=ValidityState;
globalThis.Option=OptionElement;
globalThis.WheelEvent = class WheelEvent extends Event {};
globalThis.TouchEvent = class TouchEvent extends Event {};

const POINTER_TYPES = ["pointerdown", "pointerup", "pointermove", "pointerover", "pointerout", "pointerenter", "pointerleave", "pointercancel", "gotpointercapture", "lostpointercapture", "click", "auxclick", "contextmenu"];
const MOUSE_TYPES = [...POINTER_TYPES, "mousedown", "mouseup", "mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave", "dblclick", "wheel", "dragstart", "drag", "dragenter", "dragover", "dragleave", "drop", "dragend"];
const HOST_TYPES = {
  KeyboardEvent: ["keydown", "keyup"],
  MouseEvent: MOUSE_TYPES,
  PointerEvent: POINTER_TYPES,
  WheelEvent: ["wheel"],
  DragEvent: ["dragstart", "drag", "dragenter", "dragover", "dragleave", "drop", "dragend"],
  FocusEvent: ["focus", "blur", "focusin", "focusout"],
  InputEvent: ["input", "beforeinput"],
  TouchEvent: ["touchstart", "touchmove", "touchend", "touchcancel"],
  AnimationEvent: ["animationstart", "animationiteration", "animationend", "animationcancel"],
  TransitionEvent: ["transitionrun", "transitionstart", "transitionend", "transitioncancel"],
  SubmitEvent: ["submit"],
  FormDataEvent: ["formdata"],
};
HOST_TYPES.UIEvent = [...MOUSE_TYPES, "keydown", "keyup", "focus", "blur", "focusin", "focusout", "input", "beforeinput", "touchstart", "touchmove", "touchend", "touchcancel"];
for (const [name,types] of Object.entries(HOST_TYPES)) {
  const Class=globalThis[name] ??= class extends Event {};
  if (typeof Symbol.hasInstance==="symbol") Object.defineProperty(Class,Symbol.hasInstance,{
    configurable:true,value(value) {
      return this.prototype.isPrototypeOf(value) || (value instanceof CoreEvent && types.includes(value.type));
    }
  });
}
if (typeof Symbol.hasInstance==="symbol") Object.defineProperty(Event,Symbol.hasInstance,{
  configurable:true,value(value) {
    return this.prototype.isPrototypeOf(value) || (this===Event && value instanceof CoreEvent);
  }
});
globalThis.ProgressEvent ??= class ProgressEvent extends Event {};
for (const [name,n] of [["DOM_DELTA_PIXEL",0],["DOM_DELTA_LINE",1],["DOM_DELTA_PAGE",2]]) {
  Object.defineProperty(WheelEvent,name,{value:n});
  Object.defineProperty(WheelEvent.prototype,name,{value:n});
}

// Document and window contribute to the root listener mask, but their
// handlers keep their own positions and currentTarget in the dispatch path.
html._outerHandlers=[];
function rootEvents(target) {
  const add=target.addEventListener, remove=target.removeEventListener, dispatch=target.dispatchEvent;
  const routed=type=>!add || /^(mouse|pointer|key|touch|wheel|click|scroll|focus|blur|load|selectionchange|input|beforeinput|change|copy|cut|paste|submit|reset)/.test(type);
  const handlers=[];
  const capture=options=>options===true || !!options?.capture;
  const find=(type,fn,options)=>handlers.find(h=>h.type===type && h.fn===fn && h.cap===capture(options));
  target.addEventListener=(type,fn,options)=>{
    if (!routed(type)) return add.call(target,type,fn,options);
    if (!fn || options?.signal?.aborted || find(type,fn,options)) return;
    const passive=options?.passive ?? (type==="wheel" || type==="touchstart" || type==="touchmove");
    const entry={type,fn,cap:capture(options),once:!!options?.once,passive};
    handlers.push(entry);
    html._outerHandlers.push(entry);
    html._syncMask();
    options?.signal?.addEventListener("abort",()=>target.removeEventListener(type,fn,options),{once:true});
  };
  target.removeEventListener=(type,fn,options)=>{
    if (remove && !routed(type)) return remove.call(target,type,fn,options);
    const h=find(type,fn,options);
    if (!h) return;
    handlers.splice(handlers.indexOf(h),1);
    html._outerHandlers.splice(html._outerHandlers.indexOf(h),1);
    html._syncMask();
  };
  target._run=(event,cap)=>{
    for (const h of handlers.slice()) {
      if (event._immediate) break;
      if (h.type!==event.type || h.cap!==cap || !handlers.includes(h)) continue;
      if (h.once) target.removeEventListener(h.type,h.fn,cap);
      event.passive=event._inPassive=h.passive;
      try {
        if (typeof h.fn==="function") h.fn.call(target,event);
        else h.fn.handleEvent(event);
      } finally { event.passive=event._inPassive=false; }
    }
  };
  target.dispatchEvent=event=>{
    if (dispatch && !routed(event.type)) return dispatch.call(target,event);
    for (const [key,value] of [["target",target],["currentTarget",target],["eventPhase",2]]) {
      Object.defineProperty(event,key,{value,writable:true,configurable:true});
    }
    try { target._run(event,true); target._run(event,false); }
    finally { event.currentTarget=null; event.eventPhase=0; }
    return !event.defaultPrevented;
  };
}
rootEvents(doc);
rootEvents(globalThis);
setOuterTargets(doc,globalThis);
