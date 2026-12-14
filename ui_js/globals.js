// Optional DOM globals. Register @silkui/core/globals only for applications
// which mount a document, leaving ordinary core and worker realms untouched.
import { InputEvent, CompositionEvent, execCommand, queryCommandSupported, queryCommandEnabled,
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
function create(tag, options) {
  const element = createElement(tag, options);
  if (element.localName === "dialog") {
    element.style.display = "none";
    element.open = false;
    element.showModal = () => {
      element.open = true;
      element.setAttribute("open","");
      element.style.display = "block";
      element.setAttribute("focusTrap","");
    };
    element.close = () => {
      element.open = false;
      element.removeAttribute("open");
      element.removeAttribute("focusTrap");
      element.style.display = "none";
    };
  }
  return element;
}
const doc = {
  documentElement: html, head, body, nodeType: 9, createElement: create,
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
globalThis.ValidityState=ValidityState;
globalThis.Option=OptionElement;
globalThis.WheelEvent = class WheelEvent extends Event {};
globalThis.TouchEvent = class TouchEvent extends Event {};

// These root event targets have no tree node. Relay pointer listeners through
// the document element so its native listener mask includes them too.
function rootEvents(target) {
  const add = target.addEventListener;
  const remove = target.removeEventListener;
  const dispatch = target.dispatchEvent;
  const routed = type => type === "wheel" || type.startsWith("touch");
  const handlers = [];
  const capture = options => options === true || !!options?.capture;
  const find = (type,fn,options) => handlers.find(h => h.type===type && h.fn===fn && h.cap===capture(options));
  target.addEventListener = (type,fn,options) => {
    if (add && !routed(type)) return add(type,fn,options);
    if (!fn || options?.signal?.aborted || find(type,fn,options)) return;
    const run = ev => {
      if (options?.once) target.removeEventListener(type,fn,options);
      if (typeof fn === "function") fn.call(target,ev);
      else fn.handleEvent(ev);
    };
    handlers.push({ type, fn, cap: capture(options), run });
    html.addEventListener(type,run,options);
    options?.signal?.addEventListener("abort",()=>target.removeEventListener(type,fn,options),{once:true});
  };
  target.removeEventListener = (type,fn,options) => {
    if (remove && !routed(type)) return remove(type,fn,options);
    const h = find(type,fn,options);
    if (!h) return;
    handlers.splice(handlers.indexOf(h),1);
    html.removeEventListener(type,h.run,options);
  };
  target.dispatchEvent = event => {
    if (dispatch && !routed(event.type)) return dispatch(event);
    event.target = event.currentTarget = target;
    event.eventPhase = 2;
    for (const h of handlers.slice()) {
      if (event._immediate) break;
      if (h.type !== event.type) continue;
      const entry = html._handlers.find(item => item.fn===h.run);
      if (!entry) continue;
      event.passive = entry.passive;
      try { h.run(event); } finally { event.passive = false; }
    }
    event.currentTarget = null;
    event.eventPhase = 0;
    return !event.defaultPrevented;
  };
}
rootEvents(doc);
rootEvents(globalThis);
