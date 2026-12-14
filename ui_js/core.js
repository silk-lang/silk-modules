// Adapted from @silkui/core. DOM objects retain identity while the Vel
// bridge consumes mutations addressed by numeric node keys.
const host = globalThis.__ui;
const native = globalThis.__velUI;
const nodes = [];
let nextId = 0;
let root = null;
let focused = null;
const kinds = "pointerdown pointerup click pointermove pointerenter pointerleave wheel keydown keyup focus blur input scroll layout pointercancel gotpointercapture lostpointercapture load error transitionrun transitionstart transitionend transitioncancel animationstart animationiteration animationend animationcancel selectionchange pointerover pointerout touchstart touchmove touchend touchcancel copy cut paste beforeinput closerequest navigate".split(" ");
const noBubble = "pointerenter pointerleave focus blur scroll layout load error".split(" ");

function capture(options) {
  return options === true || !!(options && options.capture);
}
function syncMask(node) {
  let bits = 0;
  for (const listener of node._handlers) {
    const i = kinds.indexOf(listener.type);
    if (i < 0) continue;
    const bit = i === 18 ? 17 : i >= 38 ? 18 : i >= 34 ? 31 : i >= 30 ? 30 : i;
    bits |= 1 << bit;
  }
  host.listen(node._id, bits >>> 0);
}
function deliver(event, node, phase, capturing) {
  event.eventPhase = phase;
  event.currentTarget = node;
  const snapshot = node._handlers.slice();
  for (const entry of snapshot) {
    if (event.immediate) break;
    if (entry.type !== event.type || entry.capture !== capturing || !node._handlers.includes(entry)) continue;
    if (entry.once) node.removeEventListener(entry.type, entry.fn, entry.capture);
    event.passive = entry.passive;
    if (typeof entry.fn === "function") entry.fn.call(node, event);
    else entry.fn.handleEvent(event);
    event.passive = false;
  }
}
function send(target, type, x, y, extra) {
  if (!target) return false;
  const path = [];
  for (let it = target; it; it = it.parentNode) path.push(it);
  const event = {
    type, target, x, y, clientX: x, clientY: y, pageX: x, pageY: y,
    bubbles: !noBubble.includes(type), cancelable: true, defaultPrevented: false,
    stopped: false, immediate: false, timeStamp: performance.now(),
    preventDefault() { if (this.cancelable && !this.passive) this.defaultPrevented = true; },
    stopPropagation() { this.stopped = true; },
    stopImmediatePropagation() { this.stopped = true; this.immediate = true; },
    composedPath() { return path.slice(); },
  };
  if (extra) {
    Object.assign(event, extra);
    event.bounds = { x: extra.left, y: extra.top, width: extra.width, height: extra.height };
    event.relatedTarget = nodes[extra.related] || null;
    if (type === "input") {
      const before = target._data;
      const after = event.value;
      let start = 0;
      let end = 0;
      while (start < before.length && start < after.length && before[start] === after[start]) start++;
      while (end < before.length-start && end < after.length-start && before[before.length-1-end] === after[after.length-1-end]) end++;
      event.data = after.slice(start,after.length-end) || null;
      target._data = event.value;
      target.selectionStart = event.selectionStart;
      target.selectionEnd = event.selectionEnd;
    }
  }
  if (type === "focus") focused = target;
  if (type === "blur" && focused === target) focused = null;
  for (let i = path.length - 1; i > 0 && !event.stopped; i--) deliver(event, path[i], 1, true);
  if (!event.stopped) {
    deliver(event, target, 2, true);
    deliver(event, target, 2, false);
  }
  if (event.bubbles) for (let i = 1; i < path.length && !event.stopped; i++) deliver(event, path[i], 3, false);
  event.currentTarget = null;
  event.eventPhase = 0;
  return event.defaultPrevented;
}
host.dispatch = function(kind, target, x, y, extra) {
  const node = nodes[target];
  const type = kinds[kind];
  if (!node) return false;
  const prevented = send(node,type,x,y,extra);
  if (prevented) return true;
  if (type === "pointerdown" && send(node, "mousedown", x, y, extra)) return true;
  if (type === "pointerup") send(node, "mouseup", x, y, extra);
  defaultPointer(type, node, x);
  return false;
};

const unitless = "opacity z-index font-weight line-height flex flex-grow flex-shrink order zoom scale aspect-ratio orphans widows column-count grid-row grid-column".split(" ");
const propertyNames = {};
function cssName(key) {
  const cached = propertyNames[key];
  if (typeof cached === "string") return cached;
  if (key.slice(0, 2) === "--") return key;
  let name = "";
  for (let i = 0; i < key.length; i++) {
    const code = key.charCodeAt(i);
    name += code >= 65 && code <= 90 ? "-" + key[i].toLowerCase() : key[i];
  }
  propertyNames[key] = name;
  return name;
}
function cssValue(name, value) {
  if (value === null || value === undefined) return "";
  if (typeof value !== "number" || unitless.includes(name) || name.slice(0, 2) === "--") return String(value);
  return value + "px";
}

export class CSSStyleDeclaration {
  constructor(node, state) { this._node = node; this._state = state; this._text = ""; }
  _commit(text) {
    if (this._text === text) return;
    this._text = text;
    if (text) host.style(this._node._id, text, this._state);
    else host.clearStyle(this._node._id, this._state);
  }
  get cssText() { return this._text; }
  set cssText(value) { this._commit(native(100, String(value))); }
  get length() { return native(101, this._text); }
  item(index) { return native(102, this._text, index); }
  getPropertyValue(name) { return native(103, this._text, name); }
  getPropertyPriority(name) { return native(104, this._text, name); }
  setProperty(name, value, priority = "") {
    this._commit(native(105, this._text, name, String(value), priority));
  }
  removeProperty(name) {
    const old = this.getPropertyValue(name);
    this._commit(native(105, this._text, name, "", ""));
    return old;
  }
  set(properties) {
    if (typeof properties === "string") this.cssText = properties;
    else if (properties) {
      let text = this._text;
      for (const key of Object.keys(properties)) {
        const name = cssName(key);
        const value = cssValue(name, properties[key]);
        text = native(105, text, name, value, "");
      }
      this._commit(text);
    }
    return this;
  }
}

export class ClassList {
  constructor(owner) { this.owner = owner; }
  get value() { return this.owner.className; }
  set value(s) { this.owner.className = s; }
  list() { return this.value.split(" ").filter(x => x); }
  get length() { return this.list().length; }
  item(i) { return this.list()[i] || null; }
  contains(token) { return this.list().includes(token); }
  add(...names) {
    const tokens = this.list();
    for (const name of names) if (!tokens.includes(name)) tokens.push(name);
    this.value = tokens.join(" ");
  }
  remove(...names) { this.value = this.list().filter(t => !names.includes(t)).join(" "); }
  toggle(name, force) {
    const add = force === undefined ? !this.contains(name) : !!force;
    if (add) this.add(name); else this.remove(name);
    return add;
  }
  replace(old, name) {
    if (!this.contains(old)) return false;
    this.value = this.list().map(t => t === old ? name : t).join(" ");
    return true;
  }
}

function include(parent, child, before) {
  if (typeof child === "string") child = createText(child);
  if (child === before && child) return child;
  if (!child || child.contains(parent) || (before && before.parentNode !== parent)) throw new TypeError("invalid tree insertion");
  const old = child.parentNode;
  if (old) old.childNodes = old.childNodes.filter(n => n !== child);
  child.parentNode = parent;
  if (before) {
    const index = parent.childNodes.indexOf(before);
    const list = parent.childNodes.slice(0, index);
    list.push(child);
    for (let i = index; i < parent.childNodes.length; i++) list.push(parent.childNodes[i]);
    parent.childNodes = list;
    host.insertBefore(parent._id, child._id, before._id);
  } else {
    parent.childNodes.push(child);
    host.append(parent._id, child._id);
  }
  return child;
}
function query(node, selector, all) {
  const result = [];
  const stack = [];
  let at = node;
  let index = 0;
  while (true) {
    if (index >= at.childNodes.length) {
      if (!stack.length) break;
      index = stack.pop();
      at = stack.pop();
    } else {
      const current = at.childNodes[index++];
      if (current.nodeType !== 1) continue;
      if (native(106, current, selector, node)) {
        if (!all) return current;
        result.push(current);
      }
      if (current.childNodes.length) {
        stack.push(at, index);
        at = current;
        index = 0;
      }
    }
  }
  return all ? result : null;
}

export class Node {
  constructor(kind, tag) {
    this._id = ++nextId;
    this._kind = kind;
    if (kind === 5) { this.width = 300; this.height = 150; }
    this.localName = tag;
    this.nodeType = kind === 1 ? 3 : 1;
    this._data = "";
    this._attrs = {};
    this._handlers = [];
    this._looks = [];
    this.childNodes = [];
    this.parentNode = null;
    this._sheets = [];
    this.style = new CSSStyleDeclaration(this, 0);
    this.classList = new ClassList(this);
    nodes[this._id] = this;
    host.create(this._id, kind, this);
  }
  get nodeId() { return this._id; }
  get width() { return this._width === undefined ? this.naturalWidth || 0 : this._width; }
  get height() { return this._height === undefined ? this.naturalHeight || 0 : this._height; }
  set width(value) {
    const size = Number(value) >>> 0;
    if (size === this._width) return;
    this._width = size;
    if (this._ctx && this._ctx._resized) this._ctx._resized();
  }
  set height(value) {
    const size = Number(value) >>> 0;
    if (size === this._height) return;
    this._height = size;
    if (this._ctx && this._ctx._resized) this._ctx._resized();
  }
  toDataURL() { return host.canvasUrl(this); }
  toBlob(fn) { return host.canvasBlob(this, fn); }
  get src() { return this.getAttribute("src") || ""; }
  set src(value) { this.setAttribute("src",value); }
  decode() {
    if (this._kind !== 3 || !host.imageSource) throw new TypeError("Image decoding unavailable");
    return host.imageDecode(this);
  }
  getContext(type, options) {
    if (this._kind !== 5 || !host.canvasContext) return null;
    return host.canvasContext(this, type, options);
  }
  getBoundingClientRect() { const r = geometry(this); return new DOMRect(r[0],r[1],r[2],r[3]); }
  getClientRects() { return this.isConnected ? [this.getBoundingClientRect()] : []; }
  get offsetWidth() { return geometry(this)[2]; }
  get offsetHeight() { return geometry(this)[3]; }
  get clientLeft() { return cssNumber(this,"border-left-width"); }
  get clientTop() { return cssNumber(this,"border-top-width"); }
  get clientWidth() { return this.offsetWidth - this.clientLeft - cssNumber(this,"border-right-width"); }
  get clientHeight() { return this.offsetHeight - this.clientTop - cssNumber(this,"border-bottom-width"); }
  get scrollWidth() { return this.clientWidth + geometry(this)[6]; }
  get scrollHeight() { return this.clientHeight + geometry(this)[7]; }
  get scrollLeft() { return geometry(this)[4]; }
  set scrollLeft(value) { this.scrollTo(value, this.scrollTop); }
  get scrollTop() { return geometry(this)[5]; }
  set scrollTop(value) { this.scrollTo(this.scrollLeft, value); }
  scrollTo(x, y) {
    if (typeof x === "object") host.scrollTo(this._id, x.left || 0, x.top || 0);
    else host.scrollTo(this._id, x, y);
  }
  scrollBy(x, y) { this.scrollTo(this.scrollLeft + x, this.scrollTop + y); }
  scrollIntoView(options) { scrollInto(this, options, false); }
  scrollIntoViewIfNeeded() { scrollInto(this, null, true); }
  get adoptedStyleSheets() { return this._sheets; }
  set adoptedStyleSheets(value) {
    this._sheets = value;
    if (root && this.isConnected) refresh();
  }
  get tagName() { return this.localName.toUpperCase(); }
  get nodeName() { return this.nodeType === 3 ? "#text" : this.tagName; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get parentElement() { return this.parentNode; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const list = this.children; return list[list.length - 1] || null; }
  get previousSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) - 1] || null : null; }
  get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; }
  get isConnected() { return root !== null && root.contains(this); }
  get data() { return this._data; }
  set data(value) { this._data = String(value); host.setText(this._id, this._data); }
  get value() { return this._data; }
  set value(value) { this.data = value; }
  get textContent() {
    if (this.nodeType === 3) return this._data;
    return this.childNodes.map(n => n.textContent).join("");
  }
  set textContent(value) {
    if (this.nodeType === 3) this.data = value;
    else { this.replaceChildren(); if (value) this.appendChild(createText(String(value))); }
  }
  get id() { return this._attrs.id || ""; }
  set id(value) { this.setAttribute("id", value); }
  get className() { return this._attrs.class || ""; }
  set className(value) { this.setAttribute("class", value); }
  get tabIndex() { return this.hasAttribute("tabIndex") ? Number(this._attrs.tabIndex) : this._kind === 2 ? 0 : -1; }
  set tabIndex(value) { this.setAttribute("tabIndex", Number(value)); }
  get disabled() { return this.hasAttribute("disabled"); }
  set disabled(value) { this.toggleAttribute("disabled", value); }
  get type() { return this._attrs.type || ""; }
  set type(value) { this.setAttribute("type", value); }
  get hidden() { return this.hasAttribute("hidden"); }
  set hidden(value) { this.toggleAttribute("hidden", value); }
  get checked() { return this.hasAttribute("checked"); }
  set checked(value) { this.toggleAttribute("checked", value); }
  setAttribute(name, value) {
    if (name === "className") name = "class";
    if (name === "tabindex") name = "tabIndex";
    this._attrs[name] = String(value);
    host.attribute(this._id, name, name === "tabIndex" ? Number(value) : String(value));
    if (this._kind === 3 && name === "src" && host.imageSource) host.imageSource(this,this.src);
  }
  getAttribute(name) { return this.hasAttribute(name) ? this._attrs[name] : null; }
  hasAttribute(name) { return this._attrs[name] !== undefined; }
  removeAttribute(name) {
    if (!this.hasAttribute(name)) return;
    delete this._attrs[name];
    host.attribute(this._id, name, null);
    if (this._kind === 3 && name === "src" && host.imageSource) host.imageSource(this,null);
  }
  toggleAttribute(name, force) {
    const add = force === undefined ? !this.hasAttribute(name) : !!force;
    if (add) this.setAttribute(name, ""); else this.removeAttribute(name);
    return add;
  }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  appendChild(child) { return include(this, child, null); }
  insertBefore(child, before) { return include(this, child, before); }
  append(...children) { for (const child of children) this.appendChild(child); }
  prepend(...children) { const before = this.firstChild; for (const child of children) include(this, child, before); }
  removeChild(child) {
    if (child.parentNode !== this) throw new TypeError("not a child");
    this.childNodes = this.childNodes.filter(node => node !== child);
    child.parentNode = null;
    host.remove(child._id);
    return child;
  }
  replaceChild(child, old) { this.insertBefore(child, old); return this.removeChild(old); }
  replaceChildren(...children) {
    while (this.lastChild) this.removeChild(this.lastChild);
    this.append.apply(this, children);
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  destroy() {
    this.remove();
    for (const node of this.childNodes.slice()) node.destroy();
    nodes[this._id] = null;
    host.destroy(this._id);
  }
  focus() { host.focus(this._id); focused = this; }
  blur() { if (focused === this) { host.blur(this._id); focused = null; } }
  click() { if (!this.disabled) send(this, "click", 0, 0); }
  setPointerCapture() { host.capture(this._id); }
  look(state) {
    const index = ["base", "hover", "active", "focus", "focusVisible", "starting"].indexOf(state);
    if (index <= 0) return this.style;
    if (!this._looks[index]) this._looks[index] = new CSSStyleDeclaration(this, index);
    return this._looks[index];
  }
  addEventListener(type, fn, options) {
    if (!fn) return;
    const cap = capture(options);
    if (this._handlers.some(h => h.type === type && h.fn === fn && h.capture === cap)) return;
    this._handlers.push({ type, fn, capture: cap, once: !!(options && options.once), passive: !!(options && options.passive) });
    syncMask(this);
  }
  removeEventListener(type, fn, options) {
    const cap = capture(options);
    this._handlers = this._handlers.filter(h => h.type !== type || h.fn !== fn || h.capture !== cap);
    syncMask(this);
  }
  matches(selector) { return native(106, this, selector, this); }
  webkitMatchesSelector(selector) { return this.matches(selector); }
  closest(selector) { for (let n = this; n; n = n.parentNode) if (n.matches(selector)) return n; return null; }
  querySelector(selector) { return query(this, selector, false); }
  querySelectorAll(selector) { return query(this, selector, true); }
}
export function createBox(style, ...children) {
  const node = new Node(0, "div");
  node.style.set(style);
  node.append.apply(node, children);
  return node;
}
export function createText(data = "") { const node = new Node(1, "#text"); node.data = data; return node; }
export function createInput(style) { const node = new Node(2, "input"); node.style.set(style); return node; }
export function createElement(tag) {
  if (tag === "input" || tag === "textarea") return new Node(2, tag);
  return new Node(tag === "img" ? 3 : tag === "canvas" ? 5 : 0, tag.toLowerCase());
}
export function createCanvas(width = 300, height = 150) {
  const canvas = createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.style.set({ width, height });
  return canvas;
}
export function createNode(kind) {
  if (kind === "box") return createBox();
  if (kind === "text") return createText();
  if (kind === "image") return createElement("img");
  return createElement(kind);
}
export function createSvgElement(tag) { return new Node(0, tag); }
export function createImage(src, style) { const image = new Node(3, "img"); image.setAttribute("src", src); image.style.set(style); return image; }
export function mount(node) { host.root(node._id); root = node; if (node.adoptedStyleSheets.length) refresh(); return node; }

if (typeof globalThis.innerWidth !== "number") globalThis.innerWidth = 1024;
if (typeof globalThis.innerHeight !== "number") globalThis.innerHeight = 768;
let cachedLayout;
let cachedRevision = -1;
let viewportWidth = 0;
let viewportHeight = 0;
function layout() {
  const revision = native(116);
  if (revision !== cachedRevision || innerWidth !== viewportWidth || innerHeight !== viewportHeight) {
    viewportWidth = innerWidth;
    viewportHeight = innerHeight;
    cachedLayout = native(115, innerWidth, innerHeight);
    cachedRevision = revision;
  }
  return cachedLayout;
}
function geometry(node) { return layout()[node._id] || [0,0,0,0,0,0,0,0]; }

export class DOMRect {
  constructor(x, y, width, height) {
    this.x = x; this.y = y;
    this.width = width; this.height = height;
    this.left = x; this.top = y;
    this.right = x + width; this.bottom = y + height;
  }
}
function refresh() { if (root) host.restyle(root._id); }
export class CSSStyleSheet {
  constructor() { this._text = ""; this._disabled = false; }
  get disabled() { return this._disabled; }
  set disabled(value) { this._disabled = !!value; refresh(); }
  replaceSync(text) { this._text = native(108, String(text)); refresh(); }
  replace(text) { this.replaceSync(text); return Promise.resolve(this); }
  insertRule(rule, index = 0) { this._text = native(109, this._text, index, rule); refresh(); return index; }
  deleteRule(index) { this._text = native(110, this._text, index); refresh(); }
  get cssRules() {
    return native(111, this._text).map(rule => ({
      selectorText: rule.selectorText, cssText: rule.selectorText + " {" + rule.body + "}",
    }));
  }
}
export function supports(key, value) { return native(107, key, value); }
globalThis.CSS = { supports };
globalThis.CSSStyleSheet = CSSStyleSheet;

function raw(node, name) { return native(112, node, name, innerWidth, innerHeight); }
function pixels(node, value) {
  const em = parseFloat(raw(node, "font-size")) || 16;
  return native(114, value, em, innerWidth, innerHeight, innerWidth);
}
function cssNumber(node, name) { return pixels(node, raw(node, name)) || 0; }
function resolved(node, name) {
  if (name === "width" || name === "height") {
    const rect = node.getBoundingClientRect();
    let used = name === "width" ? rect.width : rect.height;
    if (raw(node, "box-sizing") !== "border-box") {
      const pair = name === "width" ? ["left","right"] : ["top","bottom"];
      for (const edge of pair) {
        used -= cssNumber(node, "padding-" + edge);
        used -= cssNumber(node, "border-" + edge + "-width");
      }
    }
    return Math.max(0, used) + "px";
  }
  if (name === "white-space-collapse" || name === "text-wrap-mode") {
    const ws = raw(node, "white-space");
    if (name === "text-wrap-mode") return ws === "pre" || ws === "nowrap" ? "nowrap" : "wrap";
    if (ws === "pre" || ws === "pre-wrap") return "preserve";
    if (ws === "pre-line") return "preserve-breaks";
    if (ws === "break-spaces") return ws;
  }
  const value = raw(node, name);
  if (!value) return "";
  if (name.slice(-5) === "color") {
    const c = native(113, value);
    if (c !== undefined && (c & 255) === 255) return "rgb(" + (c >>> 24) + ", " + ((c >>> 16) & 255) + ", " + ((c >>> 8) & 255) + ")";
  }
  if (name === "transform" && value.slice(0, 11) === "translateX(") {
    const x = pixels(node, value.slice(11,-1));
    if (x !== undefined) return "matrix(1, 0, 0, 1, " + x + ", 0)";
  }
  if (value.slice(-2) === "em" || value.slice(-2) === "pt") {
    const px = pixels(name === "font-size" && node.parentNode ? node.parentNode : node, value);
    if (px !== undefined) return px + "px";
  }
  return value;
}
export function getComputedStyle(node, pseudo) {
  if (!(node instanceof Node)) throw new TypeError("expected a node");
  const read = name => pseudo ? "" : resolved(node, name);
  return new Proxy({}, {get(target, key) {
    if (key === "getPropertyValue") return read;
    return read(cssName(key));
  }});
}
globalThis.getComputedStyle = getComputedStyle;

function scrollInto(node, options, only) {
  const block = options && options.block || "start";
  if (!["start", "end", "center", "nearest"].includes(block)) throw new TypeError("invalid alignment");
  for (let parent = node.parentNode; parent; parent = parent.parentNode) {
    if (parent.scrollHeight <= parent.clientHeight) continue;
    const rect = node.getBoundingClientRect();
    const box = parent.getBoundingClientRect();
    const top = rect.top - box.top;
    const bottom = rect.bottom - box.bottom;
    if ((only || block === "nearest") && top >= 0 && bottom <= 0) continue;
    const dy = block === "end" ? bottom : only || block === "center" ? (top + bottom) / 2 :
      block === "nearest" && bottom > 0 ? bottom : top;
    parent.scrollBy(0, dy);
  }
}
export function elementsFromPoint(x, y) {
  const hits = [];
  if (!root) return hits;
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    const rect = node.getBoundingClientRect();
    if (x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom) hits.push(node);
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  const result = [];
  while (hits.length) result.push(hits.pop());
  return result;
}
export function elementFromPoint(x, y) { return elementsFromPoint(x,y)[0] || null; }

export function activeElement() { return focused; }
let observers = [];
function borderBox(node) {
  const box = node.getBoundingClientRect();
  const width = node.clientWidth - cssNumber(node,"padding-left") - cssNumber(node,"padding-right");
  const height = node.clientHeight - cssNumber(node,"padding-top") - cssNumber(node,"padding-bottom");
  return {
    target: node, contentRect: new DOMRect(0,0,width,height),
    borderBoxSize: [{ inlineSize: box.width, blockSize: box.height }],
    contentBoxSize: [{ inlineSize: width, blockSize: height }],
  };
}
function intersection(node, root) {
  const box = node.getBoundingClientRect();
  const clip = root ? root.getBoundingClientRect() : new DOMRect(0,0,innerWidth,innerHeight);
  let left = Math.max(box.left,clip.left);
  let top = Math.max(box.top,clip.top);
  let right = Math.min(box.right,clip.right);
  let bottom = Math.min(box.bottom,clip.bottom);
  for (let ancestor = node.parentNode; ancestor && ancestor !== root; ancestor = ancestor.parentNode) {
    const row = geometry(ancestor);
    if (row[6] || row[7]) {
      left = Math.max(left,row[0]); top = Math.max(top,row[1]);
      right = Math.min(right,row[0]+row[2]); bottom = Math.min(bottom,row[1]+row[3]);
    }
  }
  const visible = right >= left && bottom >= top && node.isConnected;
  const rect = visible ? new DOMRect(left,top,right-left,bottom-top) : new DOMRect(0,0,0,0);
  const area = box.width * box.height;
  return { target: node, time: performance.now(), rootBounds: clip, boundingClientRect: box,
    intersectionRect: rect, isIntersecting: visible,
    intersectionRatio: area > 0 ? rect.width * rect.height / area : visible ? 1 : 0 };
}
function observe(observer, node) {
  if (!observers.includes(observer)) observers.push(observer);
  if (!observer.targets.some(t => t.node === node)) observer.targets.push({node, previous: null});
}
function unobserve(observer, node) {
  observer.targets = observer.targets.filter(t => t.node !== node);
  if (observer.targets.length === 0) observer.disconnect();
}
export class IntersectionObserver {
  constructor(callback, options = {}) {
    this.callback = callback;
    this.targets = [];
    this.root = options.root || null;
    this.thresholds = Array.isArray(options.threshold) ? options.threshold.slice() : [options.threshold || 0];
    this.rootMargin = options.rootMargin || "0px 0px 0px 0px";
    for (const t of this.thresholds) if (t < 0 || t > 1) throw new RangeError("invalid threshold");
  }
  observe(node) { observe(this,node); }
  unobserve(node) { unobserve(this,node); }
  disconnect() { observers = observers.filter(o => o !== this); this.targets = []; }
  takeRecords() {
    const records = [];
    for (const t of this.targets) {
      const current = intersection(t.node,this.root);
      const old = t.previous;
      if (!old || current.isIntersecting !== old.isIntersecting ||
          this.thresholds.some(r => (old.intersectionRatio >= r) !== (current.intersectionRatio >= r))) records.push(current);
      t.previous = current;
    }
    return records;
  }
}
export class ResizeObserver {
  constructor(callback) { this.targets = []; this.callback = callback; }
  observe(node) { observe(this,node); }
  unobserve(node) { unobserve(this,node); }
  disconnect() { observers = observers.filter(o => o !== this); this.targets = []; }
  takeRecords() {
    const records = [];
    for (const t of this.targets) {
      const next = borderBox(t.node);
      if (!t.previous || next.contentRect.width !== t.previous.width || next.contentRect.height !== t.previous.height) records.push(next);
      t.previous = next.contentRect;
    }
    return records;
  }
}
host.observe = function () {
  for (const observer of observers.slice()) {
    const changes = observer.takeRecords();
    if (changes.length) observer.callback(changes, observer);
  }
};

function textLeaves(start) {
  const list = [];
  if (!start) return list;
  const stack = [start];
  while (stack.length) {
    const node = stack.pop();
    if (node.nodeType === 3) list.push(node);
    else for (let i = node.childNodes.length-1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  return list;
}

export class Range {
  constructor() { this.startContainer = null; this.endContainer = null; this.startOffset = 0; this.endOffset = 0; }
  setStart(node, offset) { this.startContainer = node; this.startOffset = offset; }
  setEnd(node, offset) { this.endContainer = node; this.endOffset = offset; }
  get collapsed() { return this.startContainer === this.endContainer && this.startOffset === this.endOffset; }
  collapse(toStart) {
    if (toStart) this.setEnd(this.startContainer, this.startOffset);
    else this.setStart(this.endContainer, this.endOffset);
  }
  selectNodeContents(node) {
    const leaves = textLeaves(node);
    if (leaves.length) { this.setStart(leaves[0],0); this.setEnd(leaves[leaves.length-1],leaves[leaves.length-1].data.length); }
  }
  _pieces() {
    const leaves = textLeaves(root);
    const a = leaves.indexOf(this.startContainer);
    const b = leaves.indexOf(this.endContainer);
    const pieces = [];
    if (a < 0 || b < 0) return pieces;
    const forward = a < b || (a === b && this.startOffset <= this.endOffset);
    for (let i = Math.min(a,b); i <= Math.max(a,b); i++) {
      const node = leaves[i];
      const first = i === Math.min(a,b) ? (forward ? this.startOffset : this.endOffset) : 0;
      const last = i === Math.max(a,b) ? (forward ? this.endOffset : this.startOffset) : node.data.length;
      pieces.push({ node,first,last });
    }
    return pieces;
  }
  toString() {
    let value = "";
    let parent = null;
    for (const p of this._pieces()) {
      if (parent && p.node.parentNode !== parent) value += "\n";
      value += p.node.data.slice(p.first,p.last);
      parent = p.node.parentNode;
    }
    return value;
  }
  getClientRects() {
    return this._pieces().map(p => {
      const rect = p.node.getBoundingClientRect();
      const unit = p.node.data.length ? rect.width / p.node.data.length : 0;
      return new DOMRect(rect.left + p.first * unit, rect.top, unit * (p.last-p.first), rect.height);
    });
  }
  getBoundingClientRect() {
    const rects = this.getClientRects();
    if (!rects.length) return new DOMRect(0,0,0,0);
    let x = rects[0].left, y = rects[0].top, r = rects[0].right, b = rects[0].bottom;
    for (const rect of rects) {
      x = Math.min(x,rect.left); y = Math.min(y,rect.top);
      r = Math.max(r,rect.right); b = Math.max(b,rect.bottom);
    }
    return new DOMRect(x,y,r-x,b-y);
  }
}
export function createRange() { return new Range(); }

export class Selection {
  constructor() { this.anchorNode = this.focusNode = null; this.anchorOffset = this.focusOffset = 0; }
  get rangeCount() { return this.anchorNode ? 1 : 0; }
  get isCollapsed() { return this.anchorNode === this.focusNode && this.anchorOffset === this.focusOffset; }
  get type() { return !this.anchorNode ? "None" : this.isCollapsed ? "Caret" : "Range"; }
  getRangeAt(index) {
    if (index !== 0 || !this.anchorNode) throw new RangeError("invalid selection range");
    const range = new Range();
    range.setStart(this.anchorNode,this.anchorOffset);
    range.setEnd(this.focusNode,this.focusOffset);
    return range;
  }
  setBaseAndExtent(a, start, b, end) {
    this.anchorNode = a; this.anchorOffset = start; this.focusNode = b; this.focusOffset = end;
    if (root) send(root, "selectionchange",0,0);
  }
  collapse(node, offset) { this.setBaseAndExtent(node,offset,node,offset); }
  extend(node, offset) { this.setBaseAndExtent(this.anchorNode,this.anchorOffset,node,offset); }
  addRange(r) { this.setBaseAndExtent(r.startContainer,r.startOffset,r.endContainer,r.endOffset); }
  removeAllRanges() { this.setBaseAndExtent(null,0,null,0); }
  toString() { return this.rangeCount ? this.getRangeAt(0).toString() : ""; }
}
const selection = new Selection();
export function getSelection() { return selection; }
globalThis.getSelection = getSelection;
let dragging = false;
function textOffset(node, x) {
  const box = node.getBoundingClientRect();
  if (box.width <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, (x - box.left) / box.width)) * node.data.length);
}
function defaultPointer(type, target, x) {
  if (type === "pointerdown" && target.nodeType === 3) {
    dragging = !send(target,"selectstart",x,0);
    if (dragging) selection.collapse(target,textOffset(target,x));
    else selection.removeAllRanges();
  }
  if (dragging && type === "pointermove") {
    const node = target.nodeType === 3 ? target : selection.anchorNode;
    if (node) selection.extend(node,textOffset(node,x));
  }
  if (type === "pointerup" || type === "pointercancel") dragging = false;
}
