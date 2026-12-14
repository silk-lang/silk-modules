// Adapted from @silkui/core. DOM objects retain identity while the Vel
// bridge consumes mutations addressed by numeric node keys.
const host = globalThis.__ui;
const native = globalThis.__velUI;
const nodes = [];
const registrations = {};
let nextId = 0;
let rootNode = null;
export function root() { return rootNode; }
export function nodeById(id) { return nodes[id] ?? null; }
let errorHandler;
export function setErrorHandler(callback) { errorHandler = callback; }
let scopedSheets = false;
let hasControls = false;
let focused = null;
const kinds = "pointerdown pointerup click pointermove pointerenter pointerleave wheel keydown keyup focus blur input scroll layout pointercancel gotpointercapture lostpointercapture load error transitionrun transitionstart transitionend transitioncancel animationstart animationiteration animationend animationcancel selectionchange pointerover pointerout touchstart touchmove touchend touchcancel copy cut paste beforeinput closerequest navigate".split(" ");
const noBubble = "invalid pointerenter pointerleave focus blur scroll layout load error".split(" ");

function capture(options) {
  return options === true || !!(options && options.capture);
}
function syncMask(node) {
  let bits = node._onKey ? 1 << 7 : 0;
  if (node.localName === "label" || node.localName === "button" || (node.localName === "input" &&
      ["checkbox","radio","submit","reset","image"].includes(node.type))) bits |= 4;
  if (node._kind===2) bits |= (1<<11)|(1<<27);
  if (node._kind===2 && node._handlers.some(h=>h.type==="change")) bits |= (1<<9)|(1<<10);
  if (node._editable) bits |= (1<<31)|(1<<10)|(1<<9)|(1<<7)|15;
  let active = bits;
  for (const listener of node._handlers) {
    const i = kinds.indexOf(listener.type);
    if (i < 0) continue;
    const bit = i === 18 ? 17 : i >= 38 ? 18 : i >= 34 ? 31 : i >= 30 ? 30 : i;
    bits |= 1 << bit;
    if (!listener.passive) active |= 1 << bit;
  }
  host.listen(node._id, bits >>> 0, (bits & ~active) >>> 0);
}
function deliver(event, node, phase, capturing) {
  event.eventPhase = phase;
  event.currentTarget = node;
  const snapshot = node._handlers.slice();
  for (const entry of snapshot) {
    if (event.immediate || event._immediate) break;
    if (entry.type !== event.type || entry.capture !== capturing || !node._handlers.includes(entry)) continue;
    if (entry.once) node.removeEventListener(entry.type, entry.fn, entry.capture);
    event.passive = entry.passive;
    try {
      if (typeof entry.fn === "function") entry.fn.call(node, event);
      else entry.fn.handleEvent(event);
    } catch (error) {
      if (errorHandler) errorHandler(error);
      else if (!event._listenerError) event._listenerError = { error };
    } finally { event.passive = false; }
  }
}
// Runtime selection ranges use UTF-8 bytes while script offsets count
// UTF-16 code units. Keep the native payload independent of JS strings.
function scriptOffset(text, bytes) {
  let i = 0;
  while (bytes > 0 && i < text.length) {
    const cp = text.codePointAt(i);
    bytes -= cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
    i += cp < 65536 ? 1 : 2;
  }
  return i;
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
    if (target._kind === 2 && (type === "input" || type === "selectionchange")) {
      const value = type === "input" ? event.value : target._data;
      if (event.byteSelection) {
        event.selectionStart = scriptOffset(value, event.selectionStart);
        event.selectionEnd = scriptOffset(value, event.selectionEnd);
      }
      target.selectionStart = event.selectionStart;
      target.selectionEnd = event.selectionEnd;
      target.selectionDirection = event.backward ? "backward" : "forward";
    }
    if (type === "input" && target._kind===2) {
      const before = target._data;
      const after = event.value;
      let start = 0;
      let end = 0;
      while (start < before.length && start < after.length && before[start] === after[start]) start++;
      while (end < before.length-start && end < after.length-start && before[before.length-1-end] === after[after.length-1-end]) end++;
      event.data = after.slice(start,after.length-end) || null;
      target._data = event.value;
      target._hasValue = true;
    }
  }
  if (type === "input") target._tested=true;
  if (type === "input" && target._controlStates) {
    const states = statesFor(target, false);
    if (states !== target._controlStates) { target._controlStates = states; if (scopedSheets || (rootNode && rootNode._buildSheets)) refresh(); }
  }
  if (type === "focus") {
    focused=target;
    if (target._kind===2) { target._focusValue=target.value; target._userEdited=false; }
  }
  if (type==="input" && extra && target._kind===2) target._userEdited=true;
  if (type === "blur" && focused === target) {
    focused=null;
    if (target._userEdited && target._focusValue!==target.value) send(target,"change",x,y);
    target._userEdited=false;
  }
  for (let i = path.length - 1; i > 0 && !event.stopped; i--) deliver(event, path[i], 1, true);
  if (!event.stopped) {
    deliver(event, target, 2, true);
    deliver(event, target, 2, false);
  }
  if (event.bubbles) for (let i = 1; i < path.length && !event.stopped; i++) deliver(event, path[i], 3, false);
  event.currentTarget = null;
  event.eventPhase = 0;
  if (event._listenerError) throw event._listenerError.error;
  return event.defaultPrevented;
}
function labelable(n) {
  return n.localName === "button" || n.localName === "select" || n.localName === "textarea" ||
         (n.localName === "input" && n.type !== "hidden");
}
export function findById(node, id) {
  if (!node || !id) return null;
  if (node.id === id) return node;
  for (const child of node.childNodes) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}
function labelTarget(label) {
  if (label.hasAttribute("for")) {
    const node = findById(rootNode, label.htmlFor);
    return node && labelable(node) ? node : null;
  }
  return label.querySelector("button,input:not([type=hidden]),select,textarea");
}
function activate(node, x, y, extra) {
  let control = node;
  while (control && !labelable(control) && control.localName !== "label" && control.localName !== "a") control = control.parentNode;
  if (control && isControlDisabled(control)) return false;
  const radio=control?.localName==="input" && control.type==="radio" && !control.checked;
  const toggle=radio || (control?.localName==="input" && control.type==="checkbox");
  // Tentative activation is visible inside click handlers. On cancellation
  // restore the previously checked radio before returning to the caller.
  const before=toggle && control.checked;
  const mixed=toggle && control.indeterminate;
  if (mixed) control.indeterminate=false;
  const previous=radio && radioGroupPeers(control).find(n=>n.checked);
  if (toggle) control.checked=!before;
  if (send(node,"click",x,y,extra)) {
    if (toggle) control.checked=before;
    if (mixed) control.indeterminate=true;
    if (previous) previous.checked=true;
    return true;
  }
  if (toggle) {
    send(control,"input",x,y);
    send(control,"change",x,y);
  } else if (control?.type==="submit" || control?.type==="image") {
    control.form?.requestSubmit(control);
  } else if (control?.type==="reset") {
    control.form?.reset();
  } else if (control?.localName === "label") {
    const target = labelTarget(control);
    if (target && !target.disabled) {
      target.focus();
      target.click();
    }
  }
  return false;
}
let editing;
function editor() {
  return editing ??= native("editing")()(createElement,createText,selection,send,raw,textLeaves,editingHostOf);
}
export function editingHostOf(node) {
  let host = null;
  for (let it=node; it; it=it.parentNode) {
    if (it.contentEditable==="false") break;
    if (it._editable) host = it;
  }
  return host;
}
export function execCommand(command,_showUI=false,value="") { return editor().command(command,value); }
function syncEditing(node) {
  node._editable = node.contentEditable==="true" || node.contentEditable==="plaintext-only";
  if (!node.hasAttribute("tabIndex") && node._kind!==2 && node.localName!=="button")
    host.attribute(node._id,"tabIndex",node._editable ? 0 : null);
  syncMask(node);
}
let canceledSpace = null;
host.dispatch = function(kind, target, x, y, extra, cancelable) {
  const node = nodes[target];
  const type = kinds[kind];
  if (!node) return false;
  if (kind >= 30 && kind <= 33 && host.touch) extra=host.touch(kind,node,x,y,extra,cancelable);
  if (type === "click") return activate(node,x,y,extra);
  if (type==="beforeinput" && node._editable) return editor().edit(node,extra.inputType,extra.data??extra.value??"",true);
  const prevented = send(node,type,x,y,extra);
  if (type === "keydown" && extra?.key === " ") canceledSpace = prevented ? node : null;
  if (type === "keyup" && extra?.key === " ") {
    const canceled = canceledSpace === node;
    canceledSpace = null;
    if (canceled) return true;
  }
  if (prevented) return true;
  if (type === "pointerdown" && send(node, "mousedown", x, y, extra)) return true;
  if (type === "pointerup") send(node, "mouseup", x, y, extra);
  if (type==="keydown" && node._editable && editor().move(node,extra.key,extra.shiftKey)) return true;
  if (type === "keydown" && node._onKey && node._onKey(extra.key)) return true;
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
  _commit(text, name) {
    if (this._text === text) return;
    this._text = text;
    if (!scopedSheets && text.indexOf("var(") >= 0) { scopedSheets = true; refresh(); }
    if (name && registrations[name] && registrations[name].inherits === false) {
      host.localStyle(this._node._id, text, this._state);
    } else if (text) host.style(this._node._id, text, this._state);
    else host.clearStyle(this._node._id, this._state);
  }
  get cssText() { return this._text; }
  set cssText(value) { this._commit(native(100, String(value))); }
  get length() { return native(101, this._text); }
  item(index) { return native(102, this._text, index); }
  getPropertyValue(name) { return native(103, this._text, name); }
  getPropertyPriority(name) { return native(104, this._text, name); }
  setProperty(name, value, priority = "") {
    this._commit(native(105, this._text, name, String(value), priority), name);
  }
  removeProperty(name) {
    const old = this.getPropertyValue(name);
    this._commit(native(105, this._text, name, "", ""), name);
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

// Register on the target, so unobserved writes have a single counter check.
// Only observers asking for a subtree require walking the parent chain.
let childObservers = 0, attributeObservers = 0, textObservers = 0;
let childSubtrees = 0, attributeSubtrees = 0, textSubtrees = 0;
let mutationOrder = 0, mutationQueued = false;
let mutationPending = [];
function countMutation(entry, delta) {
  if (entry.childList) {
    childObservers += delta;
    if (entry.subtree) childSubtrees += delta;
  }
  if (entry.attributes) {
    attributeObservers += delta;
    if (entry.subtree) attributeSubtrees += delta;
  }
  if (entry.characterData) {
    textObservers += delta;
    if (entry.subtree) textSubtrees += delta;
  }
}

function deliverMutations() {
  mutationQueued = false;
  const pending = mutationPending;
  mutationPending = [];
  if (pending.length > 1) pending.sort((a,b) => a._order - b._order);
  let failed;
  for (const observer of pending) {
    const records = observer.takeRecords();
    if (!records.length) continue;
    try { observer._callback.call(observer, records, observer); }
    catch (error) {
      if (errorHandler) errorHandler(error);
      else if (!failed) failed = {error};
    }
  }
  if (failed) throw failed.error;
}

function mutation(target, type, subtree, name, oldValue, added, removed, previous, next) {
  let matches;
  for (let at=target; at; at=subtree ? at.parentNode || (at===rootNode && globalThis.document) : null) {
    if (!at._mutationTargets) continue;
    for (const entry of at._mutationTargets) {
      if (!entry[type] || (at!==target && !entry.subtree)) continue;
      if (name!=null && entry.filter && !entry.filter.includes(name)) continue;
      const observer = entry.observer;
      if (matches && matches.includes(observer)) continue;
      if (subtree) (matches ??= []).push(observer);
      const keep = type==="attributes" ? entry.attributeOldValue : entry.characterDataOldValue;
      observer._records.push({
        type, target, addedNodes: added ? [added] : [], removedNodes: removed ? [removed] : [],
        previousSibling: previous ?? null, nextSibling: next ?? null,
        attributeName: name ?? null, attributeNamespace: null, oldValue: keep ? oldValue ?? null : null
      });
      if (!mutationPending.includes(observer)) mutationPending.push(observer);
      if (!mutationQueued) {
        mutationQueued = true;
        queueMicrotask(deliverMutations);
      }
    }
  }
}

export class MutationObserver {
  constructor(callback) {
    if (typeof callback!=="function") throw new TypeError("expected observer callback");
    this._callback = callback;
    this._entries = [];
    this._records = [];
    this._order = 0;
  }
  observe(target, options={}) {
    if (!(target instanceof Node) && !(target && target===globalThis.document)) return;
    const attributes = options.attributes ?? (options.attributeOldValue!==undefined || options.attributeFilter!==undefined);
    const characterData = options.characterData ?? options.characterDataOldValue!==undefined;
    if (!attributes && !characterData && !options.childList) throw new TypeError("missing observation type");
    if ((!attributes && (options.attributeOldValue || options.attributeFilter!==undefined)) ||
        (!characterData && options.characterDataOldValue)) throw new TypeError("conflicting observation options");
    const filter = options.attributeFilter===undefined ? null : Array.from(options.attributeFilter, String);
    let entry = this._entries.find(item => item.target===target);
    if (!entry) {
      entry = {target, observer:this};
      (target._mutationTargets ??= []).push(entry);
      this._entries.push(entry);
      if (!this._order) this._order = ++mutationOrder;
    } else countMutation(entry,-1);
    entry.childList = !!options.childList;
    entry.attributes = !!attributes;
    entry.characterData = !!characterData;
    entry.subtree = !!options.subtree;
    entry.attributeOldValue = !!options.attributeOldValue;
    entry.characterDataOldValue = !!options.characterDataOldValue;
    entry.filter = filter;
    countMutation(entry,1);
  }
  disconnect() {
    for (const entry of this._entries) {
      countMutation(entry,-1);
      const list = entry.target._mutationTargets;
      list.splice(list.indexOf(entry),1);
      if (!list.length) entry.target._mutationTargets = null;
    }
    this._entries = [];
    this._records = [];
    this._order = 0;
    mutationPending = mutationPending.filter(other=>other!==this);
  }
  takeRecords() {
    const records = this._records;
    this._records = [];
    return records;
  }
}

function include(parent, child, before) {
  if (typeof child === "string") child = createText(child);
  if (child === before && child) return child;
  if (!child || child.contains(parent) || (before && before.parentNode !== parent)) throw new TypeError("invalid tree insertion");
  if (child.nodeType===11) {
    for (const member of child.childNodes.slice()) include(parent,member,before);
    return child;
  }
  const old = child.parentNode;
  if (old) {
    if (childObservers) mutation(old,"childList",childSubtrees,null,null,null,child,child.previousSibling,child.nextSibling);
    old.childNodes = old.childNodes.filter(n => n !== child);
  }
  child.parentNode = parent;
  if (before) {
    const index = parent.childNodes.indexOf(before);
    const list = parent.childNodes.slice(0, index);
    list.push(child);
    for (let i = index; i < parent.childNodes.length; i++) list.push(parent.childNodes[i]);
    parent.childNodes = list;
    if (childObservers) mutation(parent,"childList",childSubtrees,null,null,child,null,list[index-1],before);
    host.insertBefore(parent._id, child._id, before._id);
  } else {
    parent.childNodes.push(child);
    if (childObservers) mutation(parent,"childList",childSubtrees,null,null,child,null,parent.childNodes[parent.childNodes.length-2]);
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

host.virtualRows = function (id, indices) {
  const node = nodes[id];
  if (node && node._requestRows) node._requestRows(indices);
  host.flush();
};

export class Node {
  constructor(kind, tag) {
    this._id = ++nextId;
    this._kind = kind;
    if (kind === 5) { this.width = 300; this.height = 150; }
    this.localName = tag;
    if (kind === 2 || tag === "button" || tag === "select") hasControls = true;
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
    if (tag === "label" || kind === 2) syncMask(this);
    if (tag === "button") {
      host.attribute(this._id, "element", tag);
      this.tabIndex = 0;
    }
  }
  get nodeId() { return this._id; }
  setVirtualList(options, request) {
    if (typeof request !== "function") throw new TypeError("expected a row callback");
    const estimate = Number(options.estimatedRowHeight);
    const overscan = options.overscan === undefined ? estimate * 3 : Number(options.overscan);
    if (!native(2010, this._id, Number(options.count), estimate, overscan, Number(options.gap || 0))) {
      throw new RangeError("invalid virtual list dimensions");
    }
    this._requestRows = request;
  }
  bindVirtualRows(indices) {
    if (indices.length !== this.childNodes.length || !native(2011, this._id)) throw new Error("invalid virtual rows");
    for (let i = 0; i < indices.length; i++) {
      if (!native(2012, this._id, indices[i], this.childNodes[i]._id)) throw new RangeError("invalid row");
    }
  }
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
  getClientRects() { return itemList(this.isConnected ? [this.getBoundingClientRect()] : []); }
  get offsetParent() { return nodeOffsets(this).parent; }
  get offsetLeft() { return nodeOffsets(this).x; }
  get offsetTop() { return nodeOffsets(this).y; }
  get scrollParent() {
    if (host.nativeGeometry) return nodes[geometry(this,true)[17]] || null;
    if (raw(this,"position")==="fixed") return null;
    for (let p=this.parentNode; p; p=p.parentNode) if (clipBox(p).scrolls) return p;
    return null;
  }
  get offsetWidth() { const row = geometry(this); return row.length > 8 ? row[8] : row[2]; }
  get offsetHeight() { const row = geometry(this); return row.length > 9 ? row[9] : row[3]; }
  get clientLeft() { return host.nativeGeometry ? geometry(this,true)[13] || 0 : cssNumber(this,"border-left-width"); }
  get clientTop() { return host.nativeGeometry ? geometry(this,true)[14] || 0 : cssNumber(this,"border-top-width"); }
  get clientWidth() {
    if (host.nativeGeometry) return geometry(this,true)[15] || 0;
    return this.offsetWidth - this.clientLeft - cssNumber(this,"border-right-width");
  }
  get clientHeight() {
    if (host.nativeGeometry) return geometry(this,true)[16] || 0;
    return this.offsetHeight - this.clientTop - cssNumber(this,"border-bottom-width");
  }
  get scrollWidth() { return this.clientWidth + geometry(this)[6]; }
  get scrollHeight() { return this.clientHeight + geometry(this)[7]; }
  get scrollLeft() { return geometry(this)[4]; }
  set scrollLeft(value) { this.scrollTo(value, this.scrollTop); }
  get scrollTop() { return geometry(this)[5]; }
  set scrollTop(value) { this.scrollTo(this.scrollLeft, value); }
  scrollTo(x, y) { scrollNode(this,x,y,false); }
  scroll(x,y) { this.scrollTo(x,y); }
  scrollBy(x, y) { scrollNode(this,x,y,true); }
  scrollIntoView(options) { scrollInto(this, options, false); }
  scrollIntoViewIfNeeded(center = true) {
    const align = center ? "center" : "nearest";
    scrollInto(this, {block:align,inline:align}, true);
  }
  get adoptedStyleSheets() {
    scopedSheets = true;
    if (!this._sheetView) {
      // Keep the underlying array available to native selector matching.
      const owner = this;
      this._sheetView = new Proxy(this._sheets, {
        set(list, name, value) {
          const changed = list[name] !== value;
          list[name] = value;
          if (changed && owner._sheets === list && rootNode && owner.isConnected) refresh();
          return true;
        },
        deleteProperty(list, name) {
          delete list[name];
          if (owner._sheets === list && rootNode && owner.isConnected) refresh();
          return true;
        }
      });
    }
    return this._sheetView;
  }
  set adoptedStyleSheets(value) {
    scopedSheets = true;
    this._sheets = Array.from(value);
    this._sheetView = null;
    if (rootNode && this.isConnected) refresh();
  }
  get tagName() { return this.localName.toUpperCase(); }
  get nodeName() { return this.nodeType === 3 ? "#text" : this.tagName; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get parentElement() { return this.parentNode?.nodeType===1 ? this.parentNode : null; }
  get nodeValue() { return this.nodeType===3 ? this.data : null; }
  set nodeValue(text) { if (this.nodeType===3) this.data=text; }
  get ownerDocument() { return globalThis.document || null; }
  getRootNode() {
    let n=this;
    while (n.parentNode) n=n.parentNode;
    return n===rootNode && globalThis.document ? globalThis.document : n;
  }
  hasChildNodes() { return this.childNodes.length>0; }
  cloneNode(deep=false) {
    if (this.nodeType===3) return createText(this.data);
    const copy=this.nodeType===11 ? createDocumentFragment() : this._svg ? createSvgElement(this.localName) :
      createElement(this.localName,this._kind===2 && this.constructor!==Input ? { type:this.type } : undefined);
    for (const key of this.getAttributeNames()) copy.setAttribute(key,this._attrs[key]);
    if (this.style.cssText && this.style.cssText!==copy.style.cssText) copy.style.cssText=this.style.cssText;
    if (this._kind===2) {
      if (this._hasValue && this.type!=="file") copy.value=this.value;
      if (this._checked!==undefined) copy.checked=this.checked;
    }
    if (deep) for (const node of this.childNodes) copy.appendChild(node.cloneNode(true));
    return copy;
  }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const list = this.children; return list[list.length - 1] || null; }
  get previousSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) - 1] || null : null; }
  get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; }
  get isConnected() { return rootNode !== null && rootNode.contains(this); }
  get data() { return this._data; }
  set data(value) {
    const text = value == null ? "" : String(value);
    if (textObservers && this.nodeType===3 && text!==this._data)
      mutation(this,"characterData",textSubtrees,null,this._data);
    this._data = text;
    host.setText(this._id, text);
  }
  get value() {
    if (this.type==="checkbox" || this.type==="radio") return this.getAttribute("value") ?? "on";
    return this._data;
  }
  set value(value) {
    this._hasValue = true;
    if (this.type==="checkbox" || this.type==="radio") { this.setAttribute("value",value); return; }
    if (this.localName==="input" && ["number","email","url","color","text","tel","password","search"].includes(this.type))
      value=formRules().sanitize(this,value);
    if (this._kind === 2 || this.nodeType === 3) this.data = value;
    else this._data = String(value);
    if (this._controlStates) updateControls(this);
  }
  get required() { return this.hasAttribute("required"); }
  set required(value) { this.toggleAttribute("required", value); }
  checkValidity() { return validate(this, false); }
  reportValidity() { return validate(this, true); }
  setCustomValidity(text) { this._error = String(text); updateControls(this); }
  get willValidate() { return candidate(this); }
  get validationMessage() { return formRules().message(this); }
  get validity() { return formRules().compute(this); }
  get name() { return this._attrs.name || ""; }
  set name(value) { this.setAttribute("name",value); }
  get form() { return formOwner(this); }
  get formNoValidate() { return this.hasAttribute("formnovalidate"); }
  set formNoValidate(value) { this.toggleAttribute("formnovalidate",value); }
  get labels() {
    let top=this;
    while (top.parentNode) top=top.parentNode;
    const out=[];
    const visit=node=>{
      if (node.localName==="label" && labelTarget(node)===this) out.push(node);
      for (const child of node.childNodes) visit(child);
    };
    visit(top);
    return out;
  }
  get multiple() { return this.hasAttribute("multiple"); }
  set multiple(value) { this.toggleAttribute("multiple",value); }
  get textContent() {
    if (this.nodeType === 3) return this._data;
    return this.childNodes.map(n => n.textContent).join("");
  }
  set textContent(value) {
    if (this.nodeType === 3) this.data = value;
    else { this.replaceChildren(); if (value) this.appendChild(createText(String(value))); }
  }
  get contentEditable() {
    const s = this._attrs.contenteditable?.toLowerCase();
    return s==="" || s==="true" ? "true" : s==="false" || s==="plaintext-only" ? s : "inherit";
  }
  set contentEditable(value) {
    const s = String(value).toLowerCase();
    if (s==="inherit") this.removeAttribute("contenteditable");
    else if (s==="true" || s==="false" || s==="plaintext-only") this.setAttribute("contenteditable",s);
    else throw new SyntaxError("invalid contentEditable value");
  }
  get isContentEditable() { return editingHostOf(this)!==null; }
  getAttributeNames() { return Object.keys(this._attrs); }
  get innerHTML() { return this.childNodes.map(htmlCodec().markupOf).join(""); }
  set innerHTML(html) { this.replaceChildren(); parseHTML(String(html ?? ""),this); }
  get outerHTML() { return htmlCodec().markupOf(this); }
  get htmlFor() { return this._attrs.for || ""; }
  set htmlFor(value) { this.setAttribute("for", value); }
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
  get defaultChecked() { return this.hasAttribute("checked"); }
  set defaultChecked(value) { this.toggleAttribute("checked",value); }
  get checked() { return this._checked ?? this.defaultChecked; }
  set checked(value) {
    if (value && this.type==="radio") {
      for (const peer of radioGroupPeers(this)) if (peer!==this && peer.checked) peer.checked=false;
    }
    this._checked=!!value;
    host.attribute(this._id,"checked",this._checked ? "" : null);
    syncValidity(this,"checked");
  }
  setAttribute(name, value) {
    if (name === "className") name = "class";
    if (name === "tabindex") name = "tabIndex";
    if (name === "ariaLevel") name = "aria-level";
    const text = String(value);
    if (attributeObservers && this.getAttribute(name)!==text)
      mutation(this,"attributes",attributeSubtrees,name==="tabIndex" ? "tabindex" : name,this.getAttribute(name));
    if (name === "precedence" || name === "blocking") { this._attrs[name] = text; return; }
    if (name === "style") this.style.cssText = text;
    const known = host.attribute(this._id, name, name === "tabIndex" ? Number(value) : text);
    if (name === "role" && known === false) console.warn("Unknown role: " + text);
    this._attrs[name] = text;
    if (name==="value" && this._kind===2 && !this._hasValue && this.type!=="checkbox" && this.type!=="radio") this.data=text;
    if (name === "type" && this.localName === "input") syncMask(this);
    if (name === "contenteditable") syncEditing(this);
    if (name==="checked" && this._checked!==undefined) host.attribute(this._id,"checked",this._checked ? "" : null);
    syncValidity(this,name);
    if (this._kind === 3 && name === "src" && host.imageSource) host.imageSource(this,this.src);
  }
  getAttribute(name) { return this._attrs[name==="tabindex" ? "tabIndex" : name] ?? null; }
  hasAttribute(name) { return this._attrs[name==="tabindex" ? "tabIndex" : name] !== undefined; }
  removeAttribute(name) {
    if (name==="tabindex") name="tabIndex";
    if (!this.hasAttribute(name)) return;
    if (attributeObservers) mutation(this,"attributes",attributeSubtrees,name==="tabIndex" ? "tabindex" : name,this.getAttribute(name));
    delete this._attrs[name];
    if (name === "precedence" || name === "blocking") return;
    if (name === "style") this.style.cssText = "";
    host.attribute(this._id, name, null);
    if (name === "type" && this.localName === "input") syncMask(this);
    if (name === "contenteditable") syncEditing(this);
    if (name==="checked" && this._checked!==undefined) host.attribute(this._id,"checked",this._checked ? "" : null);
    syncValidity(this,name);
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
    if (childObservers) mutation(this,"childList",childSubtrees,null,null,null,child,child.previousSibling,child.nextSibling);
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
  click() {
    if (this.disabled || this._clicking) return;
    this._clicking = true;
    try { activate(this, 0, 0); } finally { this._clicking = false; }
  }
  setPointerCapture() { host.capture(this._id); }
  look(state) {
    const index = ["base", "hover", "active", "focus", "focusVisible", "starting"].indexOf(state);
    if (index <= 0) return this.style;
    if (!this._looks[index]) this._looks[index] = new CSSStyleDeclaration(this, index);
    return this._looks[index];
  }
  dispatchEvent(event) {
    if (!event || !event.type) throw new TypeError("expected an event");
    const path = [];
    for (let it = this; it; it = it.parentNode) path.push(it);
    event.target = this;
    for (let i=path.length-1;i>0&&!event._stopped;i--) deliver(event,path[i],1,true);
    if (!event._stopped) {
      deliver(event,this,2,true);
      deliver(event,this,2,false);
    }
    if (event.bubbles) for (let i=1;i<path.length&&!event._stopped;i++) deliver(event,path[i],3,false);
    event.currentTarget = null;
    event.eventPhase = 0;
    if (event._listenerError) throw event._listenerError.error;
    return !event.defaultPrevented;
  }
  addEventListener(type, fn, options) {
    if (!fn || options?.signal?.aborted) return;
    if (options?.signal) options.signal.addEventListener("abort",()=>this.removeEventListener(type,fn,options),{once:true});
    const cap = capture(options);
    if (this._handlers.some(h => h.type === type && h.fn === fn && h.capture === cap)) return;
    this._handlers.push({ type, fn, capture: cap, once: !!(options && options.once), passive: options?.passive ?? (this._rootTarget && (type === "wheel" || type === "touchstart" || type === "touchmove")) });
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
export class Canvas extends Node {
  constructor() { super(5, "canvas"); }
}

export class ValidityState {
  constructor(flags = {}) {
    this.valueMissing = !!flags.valueMissing;
    this.typeMismatch = !!flags.typeMismatch;
    this.patternMismatch = !!flags.patternMismatch;
    this.tooLong = !!flags.tooLong;
    this.tooShort = !!flags.tooShort;
    this.rangeUnderflow = !!flags.rangeUnderflow;
    this.rangeOverflow = !!flags.rangeOverflow;
    this.stepMismatch = !!flags.stepMismatch;
    this.badInput = !!flags.badInput;
    this.customError = !!flags.customError;
    this.valid = !(
      this.valueMissing || this.typeMismatch || this.patternMismatch || this.tooLong
      || this.tooShort || this.rangeUnderflow || this.rangeOverflow || this.stepMismatch
      || this.badInput || this.customError
    );
  }
}

let formHelpers;
function formRules() {
  if (!formHelpers) {
    const make=host.createFormSupport || native("forms")();
    formHelpers=make(ValidityState,isControlDisabled,candidate,radioGroupPeers);
  }
  return formHelpers;
}

function lengthConstraint(node,key) {
  const text=node.getAttribute(key);
  if (!text || !/^\d+$/.test(text)) return -1;
  return Number(text);
}

export class Input extends Node {
  constructor(tag="input") { super(2,tag); }
  _reset() {
    if (this.type==="checkbox" || this.type==="radio") {
      this._checked=undefined;
      this.indeterminate=false;
      host.attribute(this._id,"checked",this.defaultChecked ? "" : null);
    } else if (this.type==="file") this.files=[];
    else {
      this.value=this.defaultValue;
      this._hasValue=false;
    }
  }
  get min() { return this._attrs.min || ""; }
  set min(value) { this.setAttribute("min",value); }
  get max() { return this._attrs.max || ""; }
  set max(value) { this.setAttribute("max",value); }
  get step() { return this._attrs.step || ""; }
  set step(value) { this.setAttribute("step",value); }
  get minLength() { return lengthConstraint(this,"minlength"); }
  set minLength(value) { this.setAttribute("minlength",value); }
  get maxLength() { return lengthConstraint(this,"maxlength"); }
  set maxLength(value) { this.setAttribute("maxlength",value); }
  get pattern() { return this._attrs.pattern || ""; }
  set pattern(value) { this.setAttribute("pattern",value); }
  get readOnly() { return this.hasAttribute("readonly"); }
  set readOnly(value) { this.toggleAttribute("readonly",value); }
  get defaultValue() { return this._attrs.value || ""; }
  set defaultValue(value) { this.setAttribute("value",value); }
  get valueAsNumber() { return formRules().parse(this.type,this.value); }
  set valueAsNumber(n) { formRules().asNumber(this,n); }
  get valueAsDate() { return formRules().asDate(this); }
  set valueAsDate(date) { formRules().setDate(this,date); }
  stepUp(n=1) { formRules().step(this,Math.trunc(Number(n)||0)); }
  stepDown(n=1) { formRules().step(this,-Math.trunc(Number(n)||0)); }
}

function optionOwner(option) {
  const parent=option.parentNode;
  if (parent?.localName==="select") return parent;
  if (parent?.localName==="optgroup" && parent.parentNode?.localName==="select") return parent.parentNode;
  return null;
}
export class OptionElement extends Node {
  constructor(text,value,defaultSelected=false,selected) {
    super(0,"option");
    if (text!==undefined) this.text=text;
    if (value!==undefined) this.value=value;
    if (defaultSelected) this.defaultSelected=true;
    if (selected!==undefined) this._selectedState=!!selected;
  }
  get defaultSelected() { return this.hasAttribute("selected"); }
  set defaultSelected(value) { this.toggleAttribute("selected",value); }
  get label() { return this._attrs.label ?? this.text; }
  set label(value) { this.setAttribute("label",value); }
  get value() { return this.getAttribute("value") ?? this.textContent.trim().replace(/\s+/g," "); }
  set value(value) { this.setAttribute("value",value); }
  get text() { return this.textContent; }
  set text(value) { this.textContent=value; }
  get index() { const p=optionOwner(this); return p ? p.options.indexOf(this) : -1; }
  get selected() {
    const owner=optionOwner(this);
    return owner ? owner.selectedOptions.includes(this) : (this._selectedState ?? this.defaultSelected);
  }
  set selected(value) {
    const owner=optionOwner(this);
    if (owner && !owner.multiple && value) owner.selectedIndex=this.index;
    else {
      this._selectedState=!!value;
      host.attribute(this._id,"selected",value ? "" : null);
      if (owner) { owner._selected=true; updateControls(owner); }
    }
  }
}

export class SelectElement extends Node {
  constructor() { super(0,"select"); this.tabIndex=0; syncMask(this); }
  get type() { return this.multiple ? "select-multiple" : "select-one"; }
  get length() { return this.options.length; }
  _reset() {
    this._selected=false;
    for (const opt of this.options) {
      opt._selectedState=undefined;
      host.attribute(opt._id,"selected",opt.defaultSelected ? "" : null);
    }
  }
  _onKey(key) {
    if (isControlDisabled(this)) return false;
    const choices=this.options, old=this.selectedIndex;
    if (!choices.length) return false;
    const back=key==="ArrowUp" || key==="ArrowLeft" || key==="End";
    const step=back ? -1 : 1;
    const letter=key && key.length===1 ? key.toLowerCase() : "";
    if (!letter && !["ArrowDown","ArrowUp","ArrowLeft","ArrowRight","Home","End"].includes(key)) return false;
    const start=key==="Home" ? 0 : key==="End" ? choices.length-1 : old+step;
    for (let i=0;i<choices.length;i++) {
      const index=letter ? (start+i)%choices.length : start+i*step;
      const option=choices[index];
      if (!option) break;
      if (isControlDisabled(option) || (letter && !option.text.toLowerCase().startsWith(letter))) continue;
      if (old!==index) {
        this.selectedIndex=index;
        send(this,"input",0,0);
        send(this,"change",0,0);
      }
      break;
    }
    return true;
  }
  get options() {
    const list=[];
    for (const child of this.childNodes) {
      if (child.localName==="option") list.push(child);
      else if (child.localName==="optgroup") for (const c of child.childNodes) if (c.localName==="option") list.push(c);
    }
    return itemList(list);
  }
  get size() { return lengthConstraint(this,"size")>0 ? Number(this._attrs.size) : 0; }
  set size(n) { this.setAttribute("size",n); }
  get selectedOptions() {
    const items=this.options;
    const selected=items.filter(c=>c._selectedState ?? c.defaultSelected);
    if (this.multiple) return itemList(selected);
    if (selected.length) return itemList([selected[selected.length-1]]);
    const first=!this._selected && this.size<=1 && items.find(c=>!isControlDisabled(c));
    return itemList(first ? [first] : []);
  }
  get selectedIndex() { return this.options.indexOf(this.selectedOptions[0]); }
  set selectedIndex(n) {
    this._selected=true;
    const options=this.options;
    for (let i=0;i<options.length;i++) {
      const value=i===n;
      const item=options[i];
      if ((item._selectedState ?? item.defaultSelected)!==value) host.attribute(item._id,"selected",value ? "" : null);
      item._selectedState=value;
    }
    if (this._controlStates) updateControls(this);
  }
  get value() { return this.selectedOptions[0]?.value ?? ""; }
  set value(value) { this.selectedIndex=this.options.findIndex(c=>c.value===String(value)); }
}

export class FormElement extends Node {
  constructor() { super(0,"form"); }
  get elements() { return formControls(this); }
  get length() { return this.elements.length; }
  get noValidate() { return this.hasAttribute("novalidate"); }
  set noValidate(value) { this.toggleAttribute("novalidate",value); }
  get method() { return this._attrs.method || "get"; }
  set method(value) { this.setAttribute("method",value); }
  get action() { return this._attrs.action || ""; }
  set action(value) { this.setAttribute("action",value); }
  get target() { return this._attrs.target || ""; }
  set target(value) { this.setAttribute("target",value); }
  requestSubmit(submitter=null) {
    if (submitter!==null) {
      if (!["button","input"].includes(submitter.localName) || !["submit","image"].includes(submitter.type))
        throw new TypeError("expected a submit button");
      if (formOwner(submitter)!==this) throw formError("NotFoundError","submitter has a different form owner");
    }
    if (!this.noValidate && !submitter?.formNoValidate && !this.reportValidity()) return;
    if (!send(this,"submit",0,0,{submitter}) && host.submitForm)
      host.submitForm(this,new FormData(this,submitter));
  }
  submit() {
    // Programmatic submission bypasses validation and the submit event.
    if (host.submitForm) host.submitForm(this,new FormData(this));
  }
  reset() {
    if (send(this,"reset",0,0)) return;
    for (const child of this.elements) {
      child._tested=false;
      if (child._reset) child._reset();
    }
    updateControls(this);
  }
}

export class ButtonElement extends Node {
  constructor() { super(0,"button"); syncMask(this); }
  get type() { return this._attrs.type==="button" || this._attrs.type==="reset" ? this._attrs.type : "submit"; }
  set type(value) { this.setAttribute("type",String(value).toLowerCase()); }
  get value() { return this._attrs.value || ""; }
  set value(value) { this.setAttribute("value",value); }
}
export class ButtonInput extends Input {
  constructor(type="button") { super(); this.type=type; }
  get value() { return this._attrs.value || ""; }
  set value(value) { this.setAttribute("value",value); }
}
export class HiddenInput extends Input {
  constructor() { super(); this.type="hidden"; this.tabIndex=-1; }
  get value() { return this._attrs.value || ""; }
  set value(value) { this.setAttribute("value",value); }
}
export class CheckInput extends Input {
  constructor(type="checkbox") { super(); this.type=type; this.indeterminate=false; }
  _onKey(key) {
    if (isControlDisabled(this)) return false;
    if (key===" ") { this.click(); return true; }
    if (this.type!=="radio") return false;
    const step=key==="ArrowLeft" || key==="ArrowUp" ? -1 : key==="ArrowRight" || key==="ArrowDown" ? 1 : 0;
    if (!step) return false;
    const peers=radioGroupPeers(this).filter(c=>!isControlDisabled(c));
    if (peers.length<2) return false;
    const other=peers[(peers.indexOf(this)+step+peers.length)%peers.length];
    other.focus();
    other.click();
    return true;
  }
}
export class ColorInput extends Input {
  constructor() { super(); this.type="color"; }
  get value() { return this._data || "#000000"; }
  set value(raw) {
    this._hasValue=true;
    this.data=formRules().sanitize(this,raw);
  }
}
export class FileInput extends Input {
  constructor() { super(); this.type="file"; this._files=itemList([]); }
  get files() { return this._files; }
  set files(value) {
    const list=Array.from(value || []);
    this._files=itemList(this.multiple ? list : list.slice(0,1));
    if (this._controlStates) updateControls(this);
  }
  get value() { return this._files.length ? "C:\\fakepath\\"+this._files[0].name : ""; }
  set value(raw) {
    if (String(raw)!=="") throw formError("InvalidStateError","Only an empty value can clear a file input");
    this.files=[];
  }
}
export class OptGroupElement extends Node {
  constructor() { super(0,"optgroup"); }
  get label() { return this._attrs.label || ""; }
  set label(value) { this.setAttribute("label",value); }
}
export class FieldSetElement extends Node {
  constructor() { super(0,"fieldset"); }
  get type() { return "fieldset"; }
  get elements() { return formControls(this); }
  checkValidity() { return true; }
  reportValidity() { return true; }
}
export class LabelElement extends Node {
  constructor() { super(0,"label"); }
  get control() { return labelTarget(this); }
  get form() { return this.control?.form || null; }
}

function attributeNumber(node,key,fallback) {
  const text=node.getAttribute(key);
  if (!text || !text.trim()) return fallback;
  const n=Number(text);
  return Number.isFinite(n) ? n : fallback;
}
function bounded(x,min,max) { return Math.min(max,Math.max(min,x)); }
export class ProgressElement extends Node {
  constructor() { super(0,"progress"); }
  get max() { const n=attributeNumber(this,"max",1); return n>0 ? n : 1; }
  set max(value) { this.setAttribute("max",Number(value)); }
  get value() { return bounded(attributeNumber(this,"value",0),0,this.max); }
  set value(value) { this.setAttribute("value",Number(value)); }
  get position() { return this.hasAttribute("value") ? this.value/this.max : -1; }
}
export class MeterElement extends Node {
  constructor() { super(0,"meter"); }
  get min() { return attributeNumber(this,"min",0); }
  set min(value) { this.setAttribute("min",Number(value)); }
  get max() { return Math.max(this.min,attributeNumber(this,"max",1)); }
  set max(value) { this.setAttribute("max",Number(value)); }
  get value() { return bounded(attributeNumber(this,"value",0),this.min,this.max); }
  set value(value) { this.setAttribute("value",Number(value)); }
  get low() { return bounded(attributeNumber(this,"low",this.min),this.min,this.max); }
  set low(value) { this.setAttribute("low",Number(value)); }
  get high() { return bounded(attributeNumber(this,"high",this.max),this.low,this.max); }
  set high(value) { this.setAttribute("high",Number(value)); }
  get optimum() { return bounded(attributeNumber(this,"optimum",(this.min+this.max)/2),this.min,this.max); }
  set optimum(value) { this.setAttribute("optimum",Number(value)); }
}
export class OutputElement extends Node {
  constructor() { super(0,"output"); }
  get type() { return "output"; }
  get defaultValue() { return this._default ?? this.textContent; }
  set defaultValue(value) {
    if (this._default===undefined) this.textContent=String(value);
    else this._default=String(value);
  }
  get value() { return this.textContent; }
  set value(value) {
    if (this._default===undefined) this._default=this.textContent;
    this.textContent=String(value);
  }
  _reset() {
    this.textContent=this.defaultValue;
    this._default=undefined;
  }
}

function formError(name,message) {
  const error=new Error(message);
  error.name=name;
  return error;
}
function formControls(node) {
  const items=[];
  let top=node;
  if (node.localName==="form") while (top.parentNode) top=top.parentNode;
  const walk=parent=>{
    for (const child of parent.childNodes) {
      if ((control(child) || ["fieldset","object","output"].includes(child.localName)) &&
          child.type!=="image" && (node.localName!=="form" || formOwner(child)===node)) items.push(child);
      walk(child);
    }
  };
  walk(top);
  const namedItem=key=>{
    if (!key) return null;
    const matches=items.filter(el=>el.id===key || el.name===key);
    if (!matches.length) return null;
    if (matches.length===1) return matches[0];
    const list=itemList(matches);
    Object.defineProperty(list,"value",{
      get() { return matches.find(el=>el.type==="radio" && el.checked)?.value ?? ""; },
      set(value) {
        const radio=matches.find(el=>el.type==="radio" && el.value===String(value));
        if (radio) radio.checked=true;
      }
    });
    return list;
  };
  items.namedItem=namedItem;
  itemList(items);
  for (const item of items) {
    for (const key of [item.id,item.name]) {
      if (key && !(key in items)) Object.defineProperty(items,key,{get:()=>namedItem(key)});
    }
  }
  return items;
}

export class RangeInput extends Input {
  constructor() {
    super("input");
    this.type = "range";
    this.min = "0";
    this.max = "100";
    this.step = "1";
    syncMask(this);
  }
  get value() { return this._data || String((Number(this.min) + Number(this.max)) / 2); }
  set value(raw) {
    const min = Number(this.min);
    const max = Math.max(min, Number(this.max));
    let n = Number(raw);
    if (!Number.isFinite(n)) n = (min + max) / 2;
    const step = Number(this.step);
    if (step > 0) n = min + Math.round((n - min) / step) * step;
    this.data = String(Math.max(min, Math.min(max, n)));
  }
  get valueAsNumber() { return Number(this.value); }
  set valueAsNumber(n) { this.value = n; }
  stepUp(n = 1) { this.value = this.valueAsNumber + n * (Number(this.step) || 1); }
  stepDown(n = 1) { this.stepUp(-n); }
  _onKey(key) {
    if (this.disabled) return false;
    const old = this.value;
    if (key === "ArrowRight" || key === "ArrowUp") this.stepUp();
    else if (key === "ArrowLeft" || key === "ArrowDown") this.stepDown();
    else if (key === "Home") this.value = this.min;
    else if (key === "End") this.value = this.max;
    else return false;
    if (this.value !== old) {
      send(this, "input", 0, 0);
      send(this, "change", 0, 0);
    }
    return true;
  }
}

function control(node) {
  const name = node.localName;
  return name === "input" || name === "textarea" || name === "select" || name === "button";
}
export function isControlDisabled(node) {
  if (!node || node.nodeType!==1) return false;
  if (node.disabled) return true;
  if (node.localName==="option" && node.parentNode?.localName==="optgroup" && node.parentNode.disabled) return true;
  for (let p=node.parentNode;p;p=p.parentNode) {
    if (p.localName!=="fieldset" || !p.disabled) continue;
    const legend=p.childNodes.find(child=>child.localName==="legend");
    if (!legend || !legend.contains(node)) return true;
  }
  return false;
}
function candidate(node) {
  if (!control(node) || node.localName==="button" || isControlDisabled(node)) return false;
  if (node.localName!=="select" && (node.readOnly || ["button","hidden","reset","submit","image"].includes(node.type))) return false;
  for (let p=node.parentNode;p;p=p.parentNode) if (p.localName==="datalist") return false;
  return true;
}
function formOwner(node) {
  if (!control(node) && !["fieldset","object","output","img"].includes(node.localName)) return null;
  const id=node.getAttribute("form");
  if (id!==null) {
    const target=id && node.isConnected && findById(rootNode,id);
    return target && target.localName==="form" ? target : null;
  }
  for (let p=node.parentNode;p;p=p.parentNode) if (p.localName==="form") return p;
  return null;
}
function visitAssociated(node,visit) {
  if (node.localName!=="form") { visitControls(node,visit); return; }
  let top=node;
  while (top.parentNode) top=top.parentNode;
  visitControls(top,child=>{if (formOwner(child)===node) visit(child);});
}
function radioGroupPeers(node) {
  const name=node.name;
  if (!name) return [node];
  let top=node;
  while (top.parentNode) top=top.parentNode;
  const form=formOwner(node), peers=[];
  visitControls(top,child=>{
    if (child.type==="radio" && child.name===name && formOwner(child)===form) peers.push(child);
  });
  return peers;
}
function validControl(node) {
  if (!candidate(node)) return true;
  if (node._error) return false;
  if (node.type==="checkbox") return !node.required || node.checked;
  if (node.type==="radio" || node.localName==="select" || node.type==="file") return formRules().compute(node).valid;
  if (!node.value) return !node.required;
  if ((!node.type || node.type==="text") && !node.pattern &&
      (!node._tested || (!node.hasAttribute("minlength") && !node.hasAttribute("maxlength")))) return true;
  return formRules().compute(node).valid;
}
const validityAttributes="required disabled checked type min max step minlength maxlength pattern readonly multiple form name value".split(" ");
function syncValidity(node,name) {
  if (!hasControls || !validityAttributes.includes(name)) return;
  if (node.localName==="fieldset" && name==="disabled") { updateControls(node); return; }
  if (!node._controlStates) return;
  if (node.type==="radio") {
    let top=node;
    while (top.parentNode) top=top.parentNode;
    updateControls(top);
  } else updateControls(node);
}

function visitControls(rootNode, visit) {
  if (control(rootNode)) visit(rootNode);
  for (const child of rootNode.childNodes) visitControls(child, visit);
}
function statesFor(node, isDefault) {
  let states = isControlDisabled(node) ? "disabled" : "enabled";
  if (isDefault) states += " default";
  if (node.required) states += " required";
  else states += " optional";
  if (node.checked) states += " checked";
  if (candidate(node)) {
    if (validControl(node)) states += node._tested ? " valid user-valid" : " valid";
    else states += node._tested ? " invalid user-invalid" : " invalid";
  }
  return states;
}
function updateControls(node) {
  const submits = [];
  let changed = false;
  visitControls(node, child => {
    let first = false;
    if ((child.localName === "button" && !child.type) || child.type === "submit") {
      let parent = child.parentNode;
      while (parent && parent.localName !== "form") parent = parent.parentNode;
      if (parent && !submits.includes(parent)) {
        submits.push(parent);
        first = true;
      }
    }
    const states = statesFor(child, first);
    if (states !== child._controlStates) {
      child._controlStates = states;
      changed = true;
    }
  });
  if (changed && rootNode && (scopedSheets || rootNode._buildSheets)) refresh();
}
function validate(node, report) {
  let valid=true, first=null;
  visitAssociated(node,child=>{
    if (candidate(child) && !validControl(child)) {
      valid=false;
      if (report) child._tested=true;
      const prevented=send(child,"invalid",0,0);
      if (report && !prevented && !first) first=child;
    }
  });
  if (report) {
    updateControls(node);
    if (first) first.focus();
  }
  return valid;
}
export class FormData {
  constructor(form, submitter=null) {
    this._entries = [];
    if (!form) return;
    visitAssociated(form, node => {
      const name = node.getAttribute("name");
      if (!name || isControlDisabled(node)) return;
      if (node.type === "reset" || node.type === "button") return;
      if ((node.type === "submit" || node.type === "image") && node !== submitter) return;
      if ((node.type === "checkbox" || node.type === "radio") && !node.checked) return;
      if (node.localName==="select") {
        for (const option of node.selectedOptions) if (!isControlDisabled(option)) this.append(name,option.value);
      } else this.append(name,node.value);
    });
  }
  append(name, value) { this._entries.push([String(name), String(value)]); }
  get(name) { for (const entry of this._entries) if (entry[0] === name) return entry[1]; return null; }
  getAll(name) { return this._entries.filter(entry => entry[0] === name).map(entry => entry[1]); }
  has(name) { return this.get(name) !== null; }
  delete(name) { this._entries = this._entries.filter(entry => entry[0] !== name); }
  set(name, value) { this.delete(name); this.append(name, value); }
  entries() { return this._entries.slice(); }
}
globalThis.FormData = FormData;

let htmlFragment;
function htmlCodec() {
  return htmlFragment ??= native("html")()(createElement, createText, createSvgElement);
}
export function parseHTML(html,parent) { return htmlCodec().parseHTML(html,parent); }

export function createBox(style, ...children) {
  const node = new Node(0, "div");
  node.style.set(style);
  node.append.apply(node, children);
  return node;
}
export class DocumentFragment extends Node {
  constructor() { super(0,"#document-fragment"); this.nodeType=11; }
  get nodeName() { return "#document-fragment"; }
  getElementById(id) { return findById(this,String(id)); }
}
export function createDocumentFragment() { return new DocumentFragment(); }

export class Text extends Node {
  constructor(data="") { super(1,"#text"); this.data=data; }
  get length() { return this.data.length; }
  substringData(offset,count) {
    offset=offset>>>0;
    if (offset>this.length) throw formError("IndexSizeError","invalid text offset");
    return this.data.substring(offset,offset+(count>>>0));
  }
  splitText(offset) {
    offset=offset>>>0;
    if (offset>this.length) throw formError("IndexSizeError","invalid text offset");
    const rest=createText(this.data.slice(offset));
    if (this.parentNode) this.parentNode.insertBefore(rest,this.nextSibling);
    if (this.deleteData) this.deleteData(offset,this.length-offset);
    else this.data=this.data.slice(0,offset);
    return rest;
  }
}
export function createText(data="") { return new Text(data); }
export class Image extends Node {
  constructor(src="") { super(3,"img"); if (src) this.src=src; }
  get currentSrc() { return this.src; }
}
export function createInput(style) { const node = new Input("input"); node.style.set(style); return node; }
export function createElement(tag, options) {
  tag = tag.toLowerCase();
  if (tag === "canvas") return new Canvas();
  if (tag === "select") return new SelectElement();
  if (tag === "optgroup") return new OptGroupElement();
  if (tag === "button") return new ButtonElement();
  if (tag === "fieldset") return new FieldSetElement();
  if (tag === "label") return new LabelElement();
  if (tag === "output") return new OutputElement();
  if (tag === "progress") return new ProgressElement();
  if (tag === "meter") return new MeterElement();
  if (tag === "option") return new OptionElement();
  if (tag === "form") return new FormElement();
  if (tag === "input" && options) {
    const type=options.type;
    if (type==="range") return new RangeInput();
    if (type==="checkbox" || type==="radio") return new CheckInput(type);
    if (type==="color") return new ColorInput();
    if (type==="file") return new FileInput();
    if (type==="hidden") return new HiddenInput();
    if (type==="button" || type==="submit" || type==="reset" || type==="image") return new ButtonInput(type);
  }
  if (tag === "input" || tag === "textarea") {
    const node = new Input(tag);
    if (options && options.type) node.type = options.type;
    return node;
  }
  if (tag==="img") return new Image();
  return new Node(0,tag);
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
export function createSvgElement(tag) {
  const node = new Node(0, tag);
  node._svg = true;
  return node;
}
export function createImage(src, style) { const image = new Image(src); image.style.set(style); return image; }
export function mount(node) { host.root(node._id); rootNode = node; if (hasControls) updateControls(node); if (scopedSheets) refresh(); return node; }

if (typeof globalThis.innerWidth !== "number") globalThis.innerWidth = 1024;
if (typeof globalThis.innerHeight !== "number") globalThis.innerHeight = 768;
let cachedLayout;
let cachedRevision = -1;
let viewportWidth = 0;
let viewportHeight = 0;
let detailedLayout = false;
let hitLayout = false;
function layout(details = false, hit = false) {
  const revision = native(116);
  const stale = revision !== cachedRevision || innerWidth !== viewportWidth || innerHeight !== viewportHeight;
  if (stale || (details && !detailedLayout) || (hit && !hitLayout)) {
    viewportWidth = innerWidth;
    viewportHeight = innerHeight;
    detailedLayout = details || (!stale && detailedLayout);
    hitLayout = hit || (!stale && hitLayout);
    cachedLayout = native(115, innerWidth, innerHeight, detailedLayout ? 1 : 0, hitLayout ? 1 : 0);
    cachedRevision = revision;
  }
  return cachedLayout;
}
function geometry(node,details = false) { return layout(details)[node._id] || [0,0,0,0,0,0,0,0]; }
function nodeOffsets(node) {
  const r = geometry(node,host.nativeGeometry);
  if (host.nativeGeometry) return {parent:nodes[r[10]] || null,x:r[11] || 0,y:r[12] || 0};
  let x=r[0], y=r[1], parent=null;
  if (raw(node,"position") !== "fixed") for (let p=node.parentNode; p; p=p.parentNode) {
    x+=p.scrollLeft;
    y+=p.scrollTop;
    const pos = raw(p,"position");
    if (pos && pos !== "static") {
      const box = p.getBoundingClientRect();
      x-=box.x+p.clientLeft;
      y-=box.y+p.clientTop;
      parent=p;
      break;
    }
  }
  return {x,y,parent};
}
function itemList(list) {
  list.item = index => list[index] || null;
  return list;
}
export class DOMRect {
  constructor(x=0,y=0,width=0,height=0) {
    this.x = x; this.y = y;
    this.width = width; this.height = height;
  }
  get left() { return Math.min(this.x,this.x+this.width); }
  get top() { return Math.min(this.y,this.y+this.height); }
  get right() { return Math.max(this.x,this.x+this.width); }
  get bottom() { return Math.max(this.y,this.y+this.height); }
  toJSON() {
    return {x:this.x,y:this.y,width:this.width,height:this.height,top:this.top,right:this.right,bottom:this.bottom,left:this.left};
  }
}
if (!globalThis.DOMRect) globalThis.DOMRect = DOMRect;
function refresh() { if (rootNode) host.restyle(rootNode._id); }
host.compileStyleSheet = text => {
  const bytes = native(119, String(text), false);
  if (bytes === undefined) throw new Error("Runtime stylesheet compilation is disabled");
  return bytes;
};
export class CSSStyleSheet {
  constructor() { this._text = ""; this._disabled = false; }
  get disabled() { return this._disabled; }
  set disabled(value) { this._disabled = !!value; refresh(); }
  replaceSync(text) {
    text = String(text);
    const compiled = native(119, text, false);
    this._text = native(108, text);
    this._compiled = compiled;
    refresh();
  }
  replaceCompiled(bytes) {
    this._compiled = native(119, bytes, true);
    this._text = "";
    refresh();
  }
  replace(text) { this.replaceSync(text); return Promise.resolve(this); }
  insertRule(rule, index = 0) { this._text = native(109, this._text, index, rule); this._compiled = undefined; refresh(); return index; }
  deleteRule(index) { this._text = native(110, this._text, index); this._compiled = undefined; refresh(); }
  get cssRules() {
    return native(111, this._text).map(rule => ({
      selectorText: rule.selectorText, cssText: rule.selectorText + " {" + rule.body + "}",
    }));
  }
}
export function supports(key, value) { return native(107, key, value); }
export function registerProperty(descriptor) {
  const name = String(descriptor.name);
  const syntax = descriptor.syntax === undefined ? "*" : String(descriptor.syntax);
  if (typeof descriptor.inherits !== "boolean") throw new TypeError("expected inherits");
  if (registrations[name]) throw new Error("property is already registered");
  const initial = descriptor.initialValue === undefined ? "" : String(descriptor.initialValue);
  const text = "@property " + name + " { syntax: '" + syntax + "'; inherits: " +
    descriptor.inherits + ";" + (initial ? " initial-value: " + initial + ";" : "") + " }";
  if (!native(117, text, name)) throw new SyntaxError("invalid custom property registration");
  registrations[name] = { inherits: descriptor.inherits, initial };
  refresh();
}
export function cssEscape(value) {
  const text = String(value);
  let result = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const character = text[i];
    if (code === 0) result += "\uFFFD";
    else if ((code >= 0x1 && code <= 0x1f) || code === 0x7f || (i === 0 && code >= 0x30 && code <= 0x39) || (i === 1 && code >= 0x30 && code <= 0x39 && text.charCodeAt(0) === 0x2d)) result += "\\" + code.toString(16) + " ";
    else if (i === 0 && text.length === 1 && code === 0x2d) result += "\\" + character;
    else if (code >= 0x80 || code === 0x2d || code === 0x5f || (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) result += character;
    else result += "\\" + character;
  }
  return result;
}

globalThis.CSS = { supports, registerProperty, escape:cssEscape };
globalThis.CSSStyleSheet = CSSStyleSheet;

function raw(node, name) { return native(112, node, name, innerWidth, innerHeight, registrations[name]); }
function pixels(node, value) {
  const em = parseFloat(raw(node, "font-size")) || 16;
  return native(114, value, em, innerWidth, innerHeight, innerWidth);
}
function cssNumber(node, name) { return pixels(node, raw(node, name)) || 0; }
function resolved(node, name) {
  if (name === "width" || name === "height") {
    let used = name === "width" ? node.offsetWidth : node.offsetHeight;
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

function scrollBehavior(behavior) {
  if (behavior === undefined || behavior === "auto") return 0;
  if (behavior === "instant") return 1;
  if (behavior === "smooth") return 2;
  throw new TypeError("invalid scroll behavior");
}
function scrollAlignment(value,fallback) {
  if (value === undefined) return fallback;
  const n = ["start","center","end","nearest"].indexOf(value);
  if (n < 0) throw new TypeError("invalid scroll alignment");
  return n;
}
function scrollTarget(node,x,y,smooth) {
  if (node._scrollFrame) cancelAnimationFrame(node._scrollFrame);
  node._scrollFrame = 0;
  if (!smooth) { host.scrollTo(node._id,x,y); return; }
  const start = performance.now(), left = node.scrollLeft, top = node.scrollTop;
  if (x === left && y === top) return;
  const step = now => {
    const t = Math.max(0,Math.min(1,(now-start)/250));
    const k = t*t*(3-2*t);
    host.scrollTo(node._id,left+(x-left)*k,top+(y-top)*k);
    node._scrollFrame = t < 1 ? requestAnimationFrame(step) : 0;
  };
  node._scrollFrame = requestAnimationFrame(step);
}
function applyScrollPlan(plan) {
  for (let i=0;i<plan.length;i+=4) scrollTarget(nodes[plan[i]],plan[i+1],plan[i+2],plan[i+3]);
}
function scrollNumber(n) { return Number.isFinite(+n) ? +n : 0; }
function scrollNode(node,x,y,by) {
  let behavior = 0;
  if (x !== null && typeof x === "object") {
    behavior = scrollBehavior(x.behavior);
    y=x.top;
    x=x.left;
  }
  const left = by || x === undefined ? node.scrollLeft : 0;
  const top = by || y === undefined ? node.scrollTop : 0;
  x = left + scrollNumber(x);
  y = top + scrollNumber(y);
  if (host.nativeGeometry && (scopedSheets || node.style._text.includes("scroll-"))) {
    applyScrollPlan(native(126,innerWidth,innerHeight,node._id,x,y,behavior));
  } else scrollTarget(node,x,y,behavior===2);
}
function axisOffset(start,end,position) {
  if (position === 0) return start;
  if (position === 1) return (start+end)/2;
  if (position === 2) return end;
  if (start<0 && end>0) return 0;
  return start<0 ? Math.max(start,end) : end>0 ? Math.min(start,end) : 0;
}
function scrollInto(node, options, only) {
  if (!options || typeof options !== "object") options = {block:options === false ? "end" : "start"};
  const block = scrollAlignment(options.block,0), inline = scrollAlignment(options.inline,3);
  const behavior = scrollBehavior(options.behavior);
  const nearest = options.container === "nearest";
  if (host.nativeGeometry) {
    applyScrollPlan(native(125,innerWidth,innerHeight,node._id,block,inline,behavior,only ? 1 : 0,nearest ? 1 : 0));
    return;
  }
  const rect = node.getBoundingClientRect();
  let x = rect.x, y = rect.y;
  for (let parent = node.parentNode; parent; parent = parent.parentNode) {
    const row = geometry(parent);
    if (!row[6] && !row[7]) continue;
    const box = parent.getBoundingClientRect();
    const left=x-box.left-parent.clientLeft, right=left+rect.width-parent.clientWidth;
    const top=y-box.top-parent.clientTop, bottom=top+rect.height-parent.clientHeight;
    if (!only || axisOffset(left,right,3) || axisOffset(top,bottom,3)) {
      const dx=Math.max(-row[4],Math.min(row[6]-row[4],axisOffset(left,right,inline)));
      const dy=Math.max(-row[5],Math.min(row[7]-row[5],axisOffset(top,bottom,block)));
      scrollTarget(parent,row[4]+dx,row[5]+dy,behavior===2);
      x-=dx;
      y-=dy;
    }
    if (nearest) break;
  }
}
export function elementsFromPoint(x, y) {
  const hits = [];
  if (!rootNode) return hits;
  if (host.nativeGeometry) {
    layout(false,true);
    const ids=native(129,Number(x),Number(y),0);
    for (const id of ids) if (nodes[id]) hits.push(nodes[id]);
    return hits;
  }
  const stack = [rootNode];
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
export function elementFromPoint(x, y) {
  if (host.hitTestAt) return host.hitTestAt(x,y);
  if (host.nativeGeometry && rootNode) {
    layout(false,true);
    const ids=native(129,Number(x),Number(y),1);
    return nodes[ids[0]] || null;
  }
  return elementsFromPoint(x,y)[0] || null;
}

export function activeElement() { return focused; }
let observers = [];
let nextObserver = 0;
const observerById = {};
function margins(input, label) {
  const parts = String(input == null ? "0px" : input).trim().split(/\s+/);
  if (!parts.length || parts.length > 4) throw new SyntaxError("invalid " + label);
  const values = [], names = [];
  let bits = 0;
  for (let side = 0; side < 4; side++) {
    const token = parts[side < parts.length ? side : side === 3 && parts.length > 1 ? 1 : 0];
    const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|%)?$/.exec(token);
    if (!m || (!m[2] && +m[1] !== 0)) throw new SyntaxError(label + " requires px or %");
    if (m[2] === "%") bits |= 1 << side;
    const value = Number(m[1]);
    values.push(value);
    names.push(value + (m[2] === "%" ? "%" : "px"));
  }
  return { values, bits, text: names.join(" ") };
}
function expanded(rect, margin) {
  const v = margin.values, bits = margin.bits;
  const top = v[0] * (bits & 1 ? rect.height / 100 : 1);
  const right = v[1] * (bits & 2 ? rect.width / 100 : 1);
  const bottom = v[2] * (bits & 4 ? rect.height / 100 : 1);
  const left = v[3] * (bits & 8 ? rect.width / 100 : 1);
  return new DOMRect(rect.left-left,rect.top-top,rect.width+left+right,rect.height+top+bottom);
}
function ratioScale() {
  const scale = globalThis.devicePixelRatio;
  return scale > 0 ? scale : 1;
}
function observerNode(target) {
  if (target && typeof target.nodeId === "number") return target;
  if (target && target.node && typeof target.node.nodeId === "number") return target.node;
  throw new TypeError("expected an element");
}
function observerSize(width,height) { return [{inlineSize:width,blockSize:height}]; }
export class IntersectionObserverEntry {
  constructor(init) { Object.assign(this,init); }
}
export class ResizeObserverEntry {
  constructor(init) { Object.assign(this,init); }
}
// The browser and Node adapters expose rectangles directly. In the Vel
// host the same tests run in silkui.observers over the live layout cache.
function resizeEntry(t) {
  const node = t.node;
  const x = cssNumber(node,"padding-left"), y = cssNumber(node,"padding-top");
  const width = Math.max(0,node.clientWidth - x - cssNumber(node,"padding-right"));
  const height = Math.max(0,node.clientHeight - y - cssNumber(node,"padding-bottom"));
  const vertical = /^(vertical|sideways)/.test(raw(node,"writing-mode"));
  const w = vertical ? height : width, h = vertical ? width : height;
  const scale = ratioScale();
  const entry = new ResizeObserverEntry({
    target:t.target,contentRect:new DOMRect(x,y,width,height),
    borderBoxSize:vertical ? observerSize(node.offsetHeight,node.offsetWidth) : observerSize(node.offsetWidth,node.offsetHeight),
    contentBoxSize:observerSize(w,h),
    devicePixelContentBoxSize:observerSize(Math.round(w*scale),Math.round(h*scale))
  });
  const size = t.kind === 2 ? entry.borderBoxSize[0] : t.kind === 3 ? entry.devicePixelContentBoxSize[0] : entry.contentBoxSize[0];
  const old = t.previous;
  t.previous = size;
  return !old || size.inlineSize !== old.inlineSize || size.blockSize !== old.blockSize ? entry : null;
}
function clipBox(node) {
  const b = node.getBoundingClientRect();
  const row = geometry(node);
  const x = row[6] || /^(auto|scroll|overlay|hidden|clip)$/.test(raw(node,"overflow-x"));
  const y = row[7] || /^(auto|scroll|overlay|hidden|clip)$/.test(raw(node,"overflow-y"));
  const rect = x || y ? new DOMRect(b.left+node.clientLeft,b.top+node.clientTop,node.clientWidth,node.clientHeight) : b;
  return {x,y,rect,scrolls:row[6] || row[7] || /^(auto|scroll|overlay)$/.test(raw(node,"overflow"))};
}
function intersectionEntry(t, observer) {
  const node = t.node, root = observer.root ? observerNode(observer.root) : null;
  const box = node.getBoundingClientRect();
  const clip = expanded(root ? clipBox(root).rect : new DOMRect(0,0,innerWidth,innerHeight),observer._margin);
  let left = Math.max(box.left,clip.left), top = Math.max(box.top,clip.top);
  let right = Math.min(box.right,clip.right), bottom = Math.min(box.bottom,clip.bottom);
  let ancestor = node.parentNode;
  while (ancestor && ancestor !== root) {
    const limit = clipBox(ancestor);
    const r = limit.scrolls ? expanded(limit.rect,observer._scroll) : limit.rect;
    if (limit.x) { left = Math.max(left,r.left); right = Math.min(right,r.right); }
    if (limit.y) { top = Math.max(top,r.top); bottom = Math.min(bottom,r.bottom); }
    ancestor = ancestor.parentNode;
  }
  const visible = right >= left && bottom >= top && node.isConnected && (!root || ancestor === root);
  const rect = visible ? new DOMRect(left,top,right-left,bottom-top) : new DOMRect(0,0,0,0);
  const area = box.width * box.height;
  const ratio = area > 0 ? Math.min(1,rect.width * rect.height / area) : visible ? 1 : 0;
  const old = t.previous;
  if (old && old.isIntersecting === visible &&
      !observer.thresholds.some(r => (old.intersectionRatio >= r) !== (ratio >= r))) return null;
  t.previous = new IntersectionObserverEntry({
    target:t.target,time:performance.now(),rootBounds:clip,boundingClientRect:box,
    intersectionRect:rect,isIntersecting:visible,intersectionRatio:ratio
  });
  return t.previous;
}
function register(observer,callback) {
  if (typeof callback !== "function") throw new TypeError("observer requires a callback");
  observer.callback = callback;
  observer._id = ++nextObserver;
  observer.targets = [];
  observer._byNode = {};
  observer._records = [];
}
function observe(observer,target,kind) {
  const node = observerNode(target), id = node.nodeId;
  let existing = observer._byNode[id];
  if (existing && existing.kind === kind) {
    if (kind) existing.target = target;
    return;
  }
  if (existing && kind) existing.target = target;
  if (!observer.targets.length) {
    observers.push(observer);
    observerById[observer._id] = observer;
    if (kind === 0 && host.nativeGeometry) {
      const m = observer._margin.values, s = observer._scroll.values;
      native(120,observer._id,observer.root ? observerNode(observer.root).nodeId : 0,
        m[0],m[1],m[2],m[3],observer._margin.bits | (observer._scroll.bits << 4),s[0],s[1],s[2],s[3]);
      for (const threshold of observer.thresholds) native(121,observer._id,threshold);
    }
  }
  if (!existing) {
    existing = {node,target};
    observer.targets.push(existing);
    observer._byNode[id] = existing;
  }
  existing.kind = kind;
  existing.previous = null;
  if (host.nativeGeometry) native(122,observer._id,id,kind);
}
function unobserve(observer,target) {
  const id = observerNode(target).nodeId;
  if (!observer._byNode[id]) return;
  delete observer._byNode[id];
  observer.targets = observer.targets.filter(t => t.node.nodeId !== id);
  if (observer.targets.length === 0) disconnect(observer);
  else if (host.nativeGeometry) native(123,observer._id,id);
}
function disconnect(observer) {
  if (!observerById[observer._id]) return;
  if (host.nativeGeometry) native(123,observer._id,0);
  delete observerById[observer._id];
  observers = observers.filter(o => o !== observer);
  observer.targets = [];
  observer._byNode = {};
}
export class IntersectionObserver {
  constructor(callback,options = {}) {
    register(this,callback);
    this.root = options.root == null ? null : options.root;
    if (this.root !== null) observerNode(this.root);
    this._margin = margins(options.rootMargin,"rootMargin");
    this._scroll = margins(options.scrollMargin,"scrollMargin");
    const v = options.threshold == null ? 0 : options.threshold;
    const levels = (Array.isArray(v) ? v : [v]).map(n => Number(n));
    for (const t of levels) if (!(t >= 0 && t <= 1)) throw new RangeError("invalid threshold");
    if (!levels.length) levels.push(0);
    levels.sort((a,b) => a-b);
    Object.defineProperties(this,{
      thresholds:{value:Object.freeze(levels),enumerable:true},
      rootMargin:{value:this._margin.text,enumerable:true},
      scrollMargin:{value:this._scroll.text,enumerable:true},
      trackVisibility:{value:false,enumerable:true},
      delay:{value:0,enumerable:true}
    });
  }
  observe(target) { observe(this,target,0); }
  unobserve(target) { unobserve(this,target); }
  disconnect() { disconnect(this); }
  takeRecords() { const records = this._records; this._records = []; return records; }
}
export class ResizeObserver {
  constructor(callback) { register(this,callback); }
  observe(target,options) {
    const box = options && options.box != null ? options.box : "content-box";
    const kind = box === "content-box" ? 1 : box === "border-box" ? 2 : box === "device-pixel-content-box" ? 3 : 0;
    if (!kind) throw new TypeError("invalid ResizeObserver box");
    observe(this,target,kind);
  }
  unobserve(target) { unobserve(this,target); }
  disconnect() { disconnect(this); }
  takeRecords() { const records = this._records; this._records = []; return records; }
}
function recordRect(values,i) { return new DOMRect(values[i],values[i+1],values[i+2],values[i+3]); }
host.observe = function () {
  if (!observers.length) return;
  if (host.nativeGeometry) {
    const a = native(124,innerWidth,innerHeight,ratioScale());
    if (!a || !a.length) return;
    for (let i=0;i<a.length;) {
      const observer = observerById[a[i+1]];
      const target = observer._byNode[a[i+2]].target;
      if (a[i] === 1) {
        observer._records.push(new IntersectionObserverEntry({
          target,time:performance.now(),isIntersecting:!!a[i+3],intersectionRatio:a[i+4],
          boundingClientRect:recordRect(a,i+5),intersectionRect:recordRect(a,i+9),rootBounds:recordRect(a,i+13)
        }));
        i+=17;
      } else {
        observer._records.push(new ResizeObserverEntry({
          target,contentRect:recordRect(a,i+3),borderBoxSize:observerSize(a[i+7],a[i+8]),
          contentBoxSize:observerSize(a[i+9],a[i+10]),devicePixelContentBoxSize:observerSize(a[i+11],a[i+12])
        }));
        i+=13;
      }
    }
  } else {
    for (const observer of observers) for (const t of observer.targets) {
      const change = t.kind ? resizeEntry(t) : intersectionEntry(t,observer);
      if (change) observer._records.push(change);
    }
  }
  let failure;
  for (const observer of observers.slice()) {
    const changes = observer.takeRecords();
    if (changes.length) {
      try { observer.callback(changes,observer); }
      catch (error) { if (!failure) failure = {error}; }
    }
  }
  if (failure) throw failure.error;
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
    let parent = this.startContainer;
    if (!parent || !this.endContainer) return [];
    while (parent.parentNode) parent=parent.parentNode;
    if (this.startContainer === this.endContainer && this.startContainer.nodeType === 3) {
      return [{node:this.startContainer,first:Math.min(this.startOffset,this.endOffset),
        last:Math.max(this.startOffset,this.endOffset)}];
    }
    const leaves = textLeaves(parent);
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
    const out = [];
    for (const p of this._pieces()) {
      if (!p.node.isConnected) continue;
      const rect = p.node.getBoundingClientRect();
      if (host.nativeGeometry) {
        const a = native(127,p.node._id,p.first,p.last);
        if (a !== undefined) {
          for (let i=0;i<a.length;i+=4) out.push(recordRect(a,i));
          continue;
        }
      }
      const unit = p.node.data.length ? rect.width / p.node.data.length : 0;
      out.push(new DOMRect(rect.left + p.first * unit, rect.top, unit * (p.last-p.first), rect.height));
    }
    return itemList(out);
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
function rangeAt(startNode,startOffset,endNode,endOffset) {
  const range = new Range();
  range.setStart(startNode,startOffset);
  range.setEnd(endNode,endOffset);
  return range;
}
export function rangeClientRects(startNode,startOffset,endNode,endOffset) {
  return rangeAt(startNode,startOffset,endNode,endOffset).getClientRects();
}
export function rangeBoundingClientRect(startNode,startOffset,endNode,endOffset) {
  return rangeAt(startNode,startOffset,endNode,endOffset).getBoundingClientRect();
}
export function caretPositionFromPoint(x,y) {
  x=Number(x); y=Number(y);
  const offsetNode=elementFromPoint(x,y);
  if (!offsetNode || offsetNode.nodeType!==3) return null;
  const rect=offsetNode.getBoundingClientRect();
  if (host.nativeGeometry) {
    const data=native(128,offsetNode._id,x,y);
    if (data!==undefined) {
      const box=recordRect(data,1);
      return {offsetNode,offset:data[0],getClientRect:()=>box};
    }
  }
  const n=offsetNode.data.length;
  const unit=n ? rect.width/n : 0;
  let offset=unit ? Math.max(0,Math.min(n,Math.round((x-rect.x)/unit))) : 0;
  const c=offsetNode.data.charCodeAt(offset);
  if (offset>0 && c>=0xdc00 && c<=0xdfff) offset--;
  const box=new DOMRect(rect.x+unit*offset,rect.y,0,rect.height);
  return {offsetNode,offset,getClientRect:()=>box};
}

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
    if (rootNode) send(rootNode, "selectionchange",0,0);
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


// WebView API adapted from @silkui/core. Shell replies are asynchronous.
const shellCalls = new Map();
let nextShellCall = 0;
function shellCall(op, fields) {
  if (!host.webViews) return Promise.resolve(0);
  const call = ++nextShellCall;
  return new Promise(resolve => {
    shellCalls.set(call, resolve);
    host.shell(call, op, fields.join("\x1f"));
  });
}
if (host.webViews) {
  host.shellAnswer = function(call, value) {
    const resolve = shellCalls.get(call);
    if (!resolve) return;
    shellCalls.delete(call);
    resolve(value);
  };
  host.shellEvent = function(kind, id, code, y, text, bytes) {
    if (kind === 20) webViewEvent(id, code, text, bytes);
  };
}
const webViews = new Map();
let nextWebView = 0;
let nextWebRequest = 0;
const webRequests = new Map();
const dataClears = new Map();

const thousandths = (value) => String(Math.round(Number(value) * 1000));

function webRequest(resolve, reject) {
  const request = ++nextWebRequest;
  webRequests.set(request, { resolve, reject });
  return request;
}

function settleWebRequest(request, ok, value, error) {
  const waiting = webRequests.get(request);
  if (!waiting) return;
  webRequests.delete(request);
  if (ok) waiting.resolve(value);
  else waiting.reject(error instanceof Error ? error : new Error(String(error)));
}

const CONSOLE_LEVELS = ["debug", "log", "info", "warning", "error"];

/** An event of a {@link WebView}: its `type` and the fields of what happened. */
export class WebViewEvent {
  constructor(type, fields) {
    this.type = type;
    Object.assign(this, fields);
  }
}

/**
 * A web view: a real browser page shown over a node. The page draws over the node's box
 * (a native view of the system's engine), follows it as layout moves it, and hides when the
 * node is not shown. Make one with {@link createWebView}.
 *
 * The view keeps the page's state as it reports it: `url`, `title`, `favicon`, `loading`,
 * `progress`, `canGoBack`, `canGoForward`, `focused`. Listen with `addEventListener(type,
 * listener)` for `loadstart`, `loadprogress`, `loadend` (`ok`, `error`, `errorCode`, a Chromium net error), `urlchange`,
 * `titlechange`, `faviconchange`, `historychange`, `navigationrequest` (answer it with
 * `answerNavigation`), `newwindow`, `focuschange`, `console` (`level`, `message`),
 * `unsupported` (`command`), `crashed` and `closed`.
 */
export class WebView {
  constructor(node, options = {}) {
    this._listeners = new Map();
    this._closed = false;
    this.id = ++nextWebView;
    this.node = node;
    this.url = options.url ?? "";
    this.title = "";
    this.favicon = "";
    this.loading = false;
    this.progress = 0;
    this.canGoBack = false;
    this.canGoForward = false;
    this.focused = false;
    webViews.set(this.id, this);
    const flags = (options.inspectable === false ? 0 : 1) | (options.askBeforeNavigating ? 2 : 0) | (options.transparent ? 4 : 0);
    /** Resolves to whether the view opened: there are web views only in a desktop window. */
    this.opened = shellCall(40, [this.id, node.nodeId, this.url, options.profile ?? "", flags]).then((value) => {
      if (value !== 1) { this._closed = true; webViews.delete(this.id); }
      return value === 1;
    });
  }

  addEventListener(type, listener) {
    let list = this._listeners.get(type);
    if (!list) { list = []; this._listeners.set(type, list); }
    if (!list.includes(listener)) list.push(listener);
  }

  removeEventListener(type, listener) {
    const list = this._listeners.get(type);
    if (list) this._listeners.set(type, list.filter(fn => fn !== listener));
  }

  _fire(type, fields = {}) {
    const event = new WebViewEvent(type, fields);
    const handler = this["on" + type];
    if (typeof handler === "function") handler.call(this, event);
    const list = this._listeners.get(type);
    if (list) for (const listener of list.slice()) listener.call(this, event);
  }

  _command(name, ...fields) {
    if (this._closed) return;
    shellCall(42, [this.id, name, ...fields]);
  }

  _ask(name, ...fields) {
    if (this._closed || !host.webViews) return Promise.reject(new Error("the web view is closed"));
    return new Promise((resolve, reject) => {
      const request = webRequest(resolve, reject);
      this._command(name, request, ...fields);
    });
  }

  navigate(url) { this.url = String(url); this._command("navigate", this.url); }
  /** Shows `html` as if loaded from `baseUrl`. */
  loadHtml(html, baseUrl = "") { this._command("loadHtml", baseUrl, html); }
  back() { this._command("back"); }
  forward() { this._command("forward"); }
  reload() { this._command("reload"); }
  /** Reloads bypassing the cache. */
  hardReload() { this._command("hardReload"); }
  stop() { this._command("stop"); }
  /** Page zoom, 1 for 100%. */
  setZoom(factor) { this._command("zoom", thousandths(factor)); }
  /** Gives the page keyboard focus. */
  focus() { this._command("focus"); }
  /** Opens the engine's developer tools (Web Inspector on macOS). */
  openDevTools() { this._command("devtools"); }
  setAudioMuted(muted) { this._command("mute", muted ? 1 : 0); }
  /** The color scheme the page sees: `"system"`, `"light"` or `"dark"`. */
  setColorScheme(scheme) { this._command("scheme", scheme === "light" || scheme === "dark" ? scheme : "system"); }
  /** Shows or hides the view; a hidden view keeps its page. */
  setShown(shown) { if (!this._closed) shellCall(44, [this.id, shown ? 1 : 0]); }

  /** Runs `script` in the page; resolves to its value (a promise is awaited), JSON-cloned. */
  evaluate(script) {
    return this._ask("evaluate", String(script)).then((json) => (json === "" ? undefined : JSON.parse(json)));
  }

  /** A text outline of what the page shows, with refs (`[ref=e12]`) on what an agent can act on. */
  snapshot() { return this._ask("snapshot"); }

  /** The page's pixels: `{ width, height, data }`, RGBA rows top first, in device pixels. */
  screenshot() { return this._ask("screenshot"); }

  /** Scrolls element `ref` (a snapshot ref) into view and clicks it with real input. */
  clickElement(ref) { return this._ask("click", String(ref)); }

  /** Focuses element `ref`, selects its value and types `text` over it with real input. */
  fillElement(ref, text) { return this._ask("fill", String(ref), String(text)); }

  /** A click at a point of the page's viewport, in CSS pixels. */
  clickAt(x, y, { button = 0, clickCount = 1, modifiers = 0 } = {}) {
    this._command("clickAt", thousandths(x), thousandths(y), button, clickCount, modifiers);
  }

  movePointer(x, y, { modifiers = 0 } = {}) { this._command("move", thousandths(x), thousandths(y), modifiers); }

  /** A wheel turn over a point, deltas in CSS pixels. */
  scroll(x, y, deltaX, deltaY, { modifiers = 0 } = {}) {
    this._command("scroll", thousandths(x), thousandths(y), thousandths(deltaX), thousandths(deltaY), modifiers);
  }

  /** Types `text` into whatever has focus in the page. */
  typeText(text) { this._command("type", String(text)); }

  /** Presses one key, by its DOM `key` value (`"Enter"`, `"a"`); modifiers shift 1, control 2, alt 4, meta 8. */
  pressKey(key, modifiers = 0) { this._command("key", modifiers, String(key)); }

  /** Answers a `navigationrequest` event. */
  answerNavigation(request, allow) { this._command("answer", request, allow ? 1 : 0); }

  /**
   * Finds `text` in the page (case insensitive) and highlights the next match, or the previous
   * one when `forward` is false; resolves to `{ matches, activeMatchOrdinal }`.
   */
  findInPage(text, { forward = true, newSession = false } = {}) {
    return this._ask("find", forward ? 1 : 0, newSession ? 1 : 0, String(text));
  }

  stopFindInPage() { this._command("stopFind"); }

  /** Closes the view; its page goes. */
  close() {
    if (this._closed) return;
    this._closed = true;
    shellCall(41, [this.id]);
  }
}

/**
 * Shows a web view over `node` (any node: the page covers its border box). Options: `url`,
 * `profile` (a name keeps cookies and storage between runs; empty forgets them),
 * `inspectable` (default true), `askBeforeNavigating`, `transparent`.
 */
export function createWebView(node, options = {}) {
  return new WebView(node, options);
}

/**
 * Clears what the pages of profile `profile` stored (an empty name: the views opened without
 * one): `cookies` (cookies and site storage) and `cache`.
 */
export function clearWebViewData({ profile = "", cookies = true, cache = true } = {}) {
  if (!host.webViews) return Promise.resolve();
  return new Promise((resolve) => {
    const request = ++nextWebRequest;
    dataClears.set(request, resolve);
    shellCall(43, [request, cookies ? 1 : 0, cache ? 1 : 0, profile]);
  });
}

function webViewEvent(id, code, text, bytes) {
  const parts = text === "" ? [] : text.split("\x1f");
  // The last field of each event may hold the separator itself.
  const rest = (from) => parts.slice(from).join("\x1f");
  if (code === 21) {
    const request = Number(parts[0]);
    const resolve = dataClears.get(request);
    dataClears.delete(request);
    if (resolve) resolve();
    return;
  }
  const view = webViews.get(id);
  if (!view) return;
  switch (code) {
    case 1: view._fire("created"); break;
    case 2:
      webViews.delete(id);
      view._fire("closed");
      break;
    case 3:
      view.loading = true;
      view._fire("loadstart", { url: rest(0) });
      break;
    case 4:
      view.progress = Number(parts[0]) / 1000;
      view._fire("loadprogress", { progress: view.progress });
      break;
    case 5:
      view.loading = false;
      view._fire("loadend", { ok: parts[0] === "1", errorCode: -Number(parts[1] ?? 0), url: parts[2] ?? "", error: rest(3) });
      break;
    case 6:
      view.url = rest(0);
      view._fire("urlchange", { url: view.url });
      break;
    case 7:
      view.title = rest(0);
      view._fire("titlechange", { title: view.title });
      break;
    case 8:
      view.canGoBack = parts[0] === "1";
      view.canGoForward = parts[1] === "1";
      view._fire("historychange", { canGoBack: view.canGoBack, canGoForward: view.canGoForward });
      break;
    case 9:
      view._fire("navigationrequest", { request: Number(parts[0]), userInitiated: parts[1] === "1", url: rest(2) });
      break;
    case 10: view._fire("newwindow", { url: rest(0) }); break;
    case 11:
      view.focused = parts[0] === "1";
      view._fire("focuschange", { focused: view.focused });
      break;
    case 12: settleWebRequest(Number(parts[0]), parts[1] === "1", rest(2), rest(2)); break;
    case 13: settleWebRequest(Number(parts[0]), true, rest(1)); break;
    case 14:
      settleWebRequest(Number(parts[0]), true, {
        width: Number(parts[1]),
        height: Number(parts[2]),
        data: new Uint8Array(Object.setPrototypeOf(bytes, ArrayBuffer.prototype)),
      });
      break;
    case 15: settleWebRequest(Number(parts[0]), parts[1] === "1", undefined, rest(2) || "the action failed"); break;
    case 16: view._fire("console", { level: CONSOLE_LEVELS[Number(parts[0])] ?? "log", message: rest(1) }); break;
    case 17: {
      const command = rest(1);
      if (Number(parts[0])) settleWebRequest(Number(parts[0]), false, undefined, command + " is not supported here");
      view._fire("unsupported", { command });
      break;
    }
    case 18: view._fire("crashed", { reason: rest(0) }); break;
    case 19:
      view.favicon = rest(0);
      view._fire("faviconchange", { url: view.favicon });
      break;
    case 20:
      settleWebRequest(Number(parts[0]), true, { matches: Number(parts[1]), activeMatchOrdinal: Number(parts[2]) });
      break;
  }
}

export function quit(code = 0) {
  if (typeof host.quit === "function") host.quit(code);
}
