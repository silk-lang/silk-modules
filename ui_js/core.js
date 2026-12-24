// Adapted from @silkui/core. DOM objects retain identity while the Silk
// bridge consumes mutations addressed by numeric node keys.
const host = globalThis.__ui;
const native = globalThis.__silkUI;
const nodes = [];
const registrations = {};
let nextId = 0;
let rootNode = null;
export function root() { return rootNode; }
export function nodeById(id) { return nodes[id] ?? null; }
let errorHandler, pendingError;
function reportError(error) {
  if (errorHandler) errorHandler(error);
  else if (!pendingError) pendingError = {error};
}
host.takeError = () => {
  const pending = pendingError;
  pendingError = null;
  if (pending) throw pending.error;
};
export function setErrorHandler(callback) { errorHandler = callback; }
let scopedSheets = false;
let hasControls = false;
let focused = null;
const kinds = "pointerdown pointerup click pointermove pointerenter pointerleave wheel keydown keyup focus blur input scroll layout pointercancel gotpointercapture lostpointercapture load error transitionrun transitionstart transitionend transitioncancel animationstart animationiteration animationend animationcancel selectionchange pointerover pointerout touchstart touchmove touchend touchcancel copy cut paste beforeinput closerequest navigate".split(" ");
const mouseOf = {pointerdown:"mousedown",pointerup:"mouseup",pointermove:"mousemove",pointerover:"mouseover",pointerout:"mouseout",pointerenter:"mouseenter",pointerleave:"mouseleave"};
const pointerOf = {selectstart:"selectionchange",mousedown:"pointerdown",mouseup:"pointerup",mousemove:"pointermove",mouseover:"pointerover",mouseout:"pointerout",mouseenter:"pointerenter",mouseleave:"pointerleave"};
const cancelableEvents = "pointerdown pointerup click wheel keydown keyup dragenter dragover drop mousedown mouseup mousemove mouseover mouseout selectstart copy cut paste beforeinput closerequest navigate submit reset invalid".split(" ");
const noBubble = "invalid mouseenter mouseleave pointerenter pointerleave focus blur scroll layout load error".split(" ");

// What events pass above the root, outermost last: the document and the window of a DOM layer
// over the tree (`@silkui/core/globals`). Each has `_run(event, capture)` as a node does.
let outerTargets = [];
// The targets above the root on the path of an event of `type`, as DOM's "get the parent"
// gives them: the document for every event, and the window for all but `load`. An event that
// does not bubble (`scroll`, `error`) still passes them in the capture phase. `layout` is the
// tree's own and stays in it.
function outerPath(type) {
  if (type === "layout") return [];
  return type === "load" ? outerTargets.slice(0, 1) : outerTargets;
}

/** Has events that reach the root go on to `targets` (outermost last), as `@silkui/core/globals` does for `document` and `window`. */
export function setOuterTargets(...targets) {
  outerTargets = targets;
}

const MODIFIER_FIELDS = { __proto__: null, Shift: "shiftKey", Control: "ctrlKey", Alt: "altKey", Meta: "metaKey" };

class CoreEvent {
  constructor(type, target) {
    this.type = type;
    this.target = target;
    this.currentTarget = null;
    this.eventPhase = 0;
    this.bubbles = !noBubble.includes(type);
    this.cancelable = cancelableEvents.includes(type);
    this.defaultPrevented = false;
    this.isTrusted = false;
    this.timeStamp = performance.now();
    this._stopped = false;
    this._immediate = false;
    this.passive = false;
  }

  getCoalescedEvents() { return this.type === "pointermove" ? [this] : []; }
  getPredictedEvents() { return []; }
  preventDefault() {
    if (this.cancelable && !this.passive && !this._inPassive) this.defaultPrevented = true;
  }

  stopPropagation() {
    this._stopped = true;
  }

  stopImmediatePropagation() {
    this._stopped = true;
    this._immediate = true;
  }

  /**
   * Whether modifier `key` ("Shift", "Control", "Alt", "Meta") was down, for keyboard, mouse,
   * pointer and touch events. Lock keys and others answer false.
   */
  getModifierState(key) {
    return this[MODIFIER_FIELDS[key]] === true;
  }

  /** The nodes the event passes, target first. */
  composedPath() {
    const path = [];
    for (let node = this.target; node; node = node.parentNode) path.push(node);
    if (outerTargets.length && path[path.length - 1] === rootNode) path.push(...outerPath(this.type));
    return path;
  }
}

// The pointers down or hovering, by `pointerId`: their buttons and the node holding their
// capture.
const pointers = new Map();

function domError(name, message) {
  const DOMExceptionClass = globalThis.DOMException;
  if (DOMExceptionClass) return new DOMExceptionClass(message, name);
  const error = new Error(message);
  error.name = name;
  return error;
}

const POINTER_TYPES = ["mouse", "pen", "touch"];
// DOM `buttons` bits by `button`: primary 1, secondary 2, auxiliary 4, back 8, forward 16.
const BUTTON_BITS = [1, 4, 2, 8, 16];

function isPointerKind(kind) {
  return kind <= 5 || kind === 14 || kind === 28 || kind === 29;
}

export {CoreEvent as Event};
const TOUCH_START = 30;
const touches = new Map();

function touchList(list) {
  list.item = (index) => list[index] ?? null;
  return list;
}

// A touch record as DOM `TouchEvent`: the finger it is about is `changedTouches[0]`, and it
// goes to the node the finger went down on. No host reports contact size or force: a touch is
// 1 by 1 pixel, as its pointer is, with force 0.
function fillTouch(event, kind, a, b, bits, d) {
  const identifier = Math.floor(bits / 256) % 16777216;
  const touch = {
    identifier,
    target: event.target,
    clientX: a,
    clientY: b,
    pageX: a,
    pageY: b,
    screenX: a,
    screenY: b,
    radiusX: 0.5,
    radiusY: 0.5,
    rotationAngle: 0,
    force: 0,
  };
  const start = touches.get(identifier);
  if (start) touch.target = start.target;
  if (kind === TOUCH_START || kind === TOUCH_START + 1) touches.set(identifier, touch);
  else touches.delete(identifier);
  event.cancelable = d === 1;
  event.changedTouches = touchList([touch]);
  event.touches = touchList([...touches.values()]);
  event.targetTouches = touchList([...touches.values()].filter((t) => t.target === event.target));
}


function fillPointer(event, kind, d) {
  const pointerId = event.pointerId ?? 1;
  const pointerType = event.pointerType ?? "mouse";
  const isPrimary = event.isPrimary ?? true;
  let pointer = pointers.get(pointerId);
  if (!pointer) {
    pointer = { buttons: 0, capture: null, primary: isPrimary, mute: false };
    // A click comes after its pointer lifted: it leaves no pointer behind.
    if (kind !== 2) pointers.set(pointerId, pointer);
  }
  if (kind === 0) pointer.buttons |= BUTTON_BITS[d] ?? 0;
  else if (kind === 1) pointer.buttons &= ~(BUTTON_BITS[d] ?? 0);
  event.pointerId = pointerId;
  event.pointerType = pointerType;
  event.isPrimary = isPrimary;
  event.buttons = pointer.buttons;
  event.pressure = pointer.buttons ? 0.5 : 0;
  event.tangentialPressure = 0;
  event.tiltX = 0;
  event.tiltY = 0;
  event.twist = 0;
  event.altitudeAngle = Math.PI / 2;
  event.azimuthAngle = 0;
  event.width = 1;
  event.height = 1;
  if (kind !== 0 && kind !== 1 && kind !== 2) event.button = kind === 3 ? -1 : 0;

  // A pointer that lifted, or a touch that left, is gone; the mouse stays.
  if ((kind === 1 && !pointer.buttons) || kind === 14) {
    pointer.capture = null;
    if (pointerType !== "mouse") pointers.delete(pointerId);
  }
}

function mouseEvent(type, from, target) {
  const event = new CoreEvent(type, target);
  event.timeStamp = from.timeStamp;
  for (const name of ["clientX", "clientY", "x", "y", "button", "buttons", "detail", "shiftKey", "ctrlKey", "altKey", "metaKey"]) {
    event[name] = from[name];
  }
  if (type === "mousemove") event.button = 0;
  return event;
}

// Mouse events after a pointer event of a mouse or pen, as the web sends them: a prevented
// `pointerdown` mutes `mousedown`, `mousemove` and `mouseup` until the pointer lifts.
function compatMouse(kind, event, target) {
  const type = mouseOf[event.type];
  if (!type) return;
  const pointer = pointers.get(event.pointerId);
  if (kind === 0 && event.defaultPrevented && pointer) pointer.mute = true;
  const muted = pointer?.mute && (kind === 0 || kind === 1 || kind === 3);
  if (kind === 1 && pointer) pointer.mute = false;
  if (muted || !event.isPrimary) return false;
  const mouse = mouseEvent(type, event, target);
  dispatchEvent(mouse);
  return mouse.defaultPrevented;
}

// The finger whose prevented `pointerdown` mutes its tap's mouse events.
let mutedTap = null;

// A tap's mouse events come just before its click, as on the web.
function compatTap(click, target) {
  if (mutedTap === click.pointerId) return;
  for (const type of ["mousemove", "mousedown", "mouseup"]) {
    const event = mouseEvent(type, click, target);
    event.buttons = type === "mousedown" ? 1 : 0;
    dispatchEvent(event);
  }
}

function adopt(event, target) {
  if (!("_stopped" in event)) {
    let stopped = false;
    let immediate = false;
    const stop = event.stopPropagation;
    const stopNow = event.stopImmediatePropagation;
    Object.defineProperties(event, {
      _stopped: { get: () => stopped || event.cancelBubble === true, configurable: true },
      _immediate: { get: () => immediate, configurable: true },
      stopPropagation: { value() { stopped = true; stop?.call(event); }, configurable: true },
      stopImmediatePropagation: { value() { stopped = immediate = true; stopNow?.call(event); }, configurable: true },
    });
  }
  if (!("_inPassive" in event)) {
    const prevent = event.preventDefault;
    Object.defineProperties(event, {
      _inPassive: { value: 0, writable: true, configurable: true },
      preventDefault: {
        value() { if (!event._inPassive) prevent?.call(event); },
        configurable: true,
      },
    });
  }
  for (const [name, value] of [["target", target], ["currentTarget", null], ["eventPhase", 0]]) {
    if (Object.getOwnPropertyDescriptor(event, name)?.writable) event[name] = value;
    else Object.defineProperty(event, name, { value, writable: true, configurable: true });
  }
  return event;
}

function propagate(event) {
  const outer = globalThis.event;
  globalThis.event = event;
  const target = event.target;
  const path = [];
  for (let node=target; node; node=node.parentNode) path.push(node);
  if (outerTargets.length && path[path.length-1] === rootNode) path.push(...outerPath(event.type));
  try {
    for (let i = path.length-1; i > 0 && !event._stopped; i--) deliver(event,path[i],1,true);
    if (!event._stopped) {
      deliver(event,target,2,true);
      if (!event._stopped) deliver(event,target,2,false);
    }
    if (event.bubbles) for (let i=1; i<path.length && !event._stopped; i++) deliver(event,path[i],3,false);
    return !event.defaultPrevented;
  } finally {
    globalThis.event = outer;
    event.eventPhase = 0;
    event.currentTarget = null;
  }
}

function capture(options) {
  return options === true || !!(options && options.capture);
}
function listenerBit(i) {
  return i === 18 ? 17 : i >= 38 ? 18 : i >= 34 ? 31 : i >= 30 ? 30 : i;
}
function syncMask(node) {
  let bits = node._onKey ? 1 << 7 : 0;
  if (node._extra) bits |= node._extra;
  if (node._href || node.localName === "label" || node.localName === "button" || (node.localName === "input" &&
      ["checkbox","radio","submit","reset","image"].includes(node.type))) bits |= 4;
  if (node._kind===2) bits |= (1<<11)|(1<<27);
  if (node._kind===2 && node._handlers.some(h=>h.type==="change")) bits |= (1<<9)|(1<<10);
  if (node._editable) bits |= (1<<31)|(1<<10)|(1<<9)|(1<<7)|15;
  let active = bits;
  const listeners = node._outerHandlers?.length ? node._handlers.concat(node._outerHandlers) : node._handlers;
  for (const listener of listeners) {
    const i = kinds.indexOf(pointerOf[listener.type] ?? listener.type);
    if (i===27 && host.documentInput && node._kind!==2) host.documentActive=true;
    if (i < 0) continue;
    const bit = listenerBit(i);
    bits |= 1 << bit;
    if (!listener.passive) active |= 1 << bit;
  }
  const passive = (bits & ~active) >>> 0;
  if (node._listen === bits && node._passive === passive) return;
  node._listen = bits;
  node._passive = passive;
  if (passive) host.listen(node._id, bits >>> 0, passive);
  else host.listen(node._id, bits >>> 0);
}
function deliver(event, node, phase, capturing) {
  event.eventPhase = phase;
  event.currentTarget = node;
  if (!node._handlers) return node._run(event,capturing);
  const snapshot = node._handlers.slice();
  for (const entry of snapshot) {
    if (event.immediate || event._immediate) break;
    if (entry.type !== event.type || entry.capture !== capturing || !node._handlers.includes(entry)) continue;
    if (entry.once) node.removeEventListener(entry.type, entry.fn, entry.capture);
    event.passive = event._inPassive = !!entry.passive;
    try {
      if (typeof entry.fn === "function") entry.fn.call(node, event);
      else entry.fn.handleEvent(event);
    } catch (error) {
      reportError(error);
    } finally { event.passive = event._inPassive = false; }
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
  const event = extra instanceof CoreEvent ? extra : new CoreEvent(type,target);
  event.x = event.clientX = event.pageX = x;
  event.y = event.clientY = event.pageY = y;
  if (extra) {
    if (event !== extra) Object.assign(event, extra);
    if (!event.bounds && extra.left !== undefined) event.bounds = { x: extra.left, y: extra.top, width: extra.width, height: extra.height };
    event.relatedTarget = nodes[extra.related] || null;
    if (target._kind === 2 && (type === "input" || type === "selectionchange")) {
      const value = type === "input" ? event.value : target._data;
      if (event.byteSelection) {
        event.selectionStart = scriptOffset(value, event.selectionStart);
        event.selectionEnd = scriptOffset(value, event.selectionEnd);
      }
      target._selectionStart = event.selectionStart;
      target._selectionEnd = event.selectionEnd;
      target._direction = event.backward ? "backward" : "forward";
      if (target instanceof RichInput && type==="selectionchange") target._selected(event.active);
    }
    if (type === "input" && target._kind===2) {
      const before = target._data;
      const after = event.value;
      let start = 0;
      let end = 0;
      while (start < before.length && start < after.length && before[start] === after[start]) start++;
      while (end < before.length-start && end < after.length-start && before[before.length-1-end] === after[after.length-1-end]) end++;
      event.data = event.inputType?.startsWith("delete") ? null : after.slice(start,after.length-end) || null;
      event.isComposing = event.isComposing ?? event.inputType==="insertCompositionText";
      if (target instanceof RichInput) {
        target._changed(after,start,before.length-end,event.data??"",event.marks,event.atoms,event.active);
        event.document=target.document;
      }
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
    if (target._editable && !target.contains(selection.focusNode)) selection.collapse(...startIn(target));
    if (target._kind===2) { target._focusValue=target.value; target._userEdited=false; }
  }
  if (type==="input" && extra && target._kind===2) target._userEdited=true;
  if (type === "blur" && focused === target) {
    focused=null;
    if (target._userEdited && target._focusValue!==target.value) send(target,"change",x,y);
    target._userEdited=false;
  }
  return !propagate(event);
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
  } else {
    for (let target=node; target; target=target.parentNode) if (target._href) {
      if (globalThis.open) globalThis.open(target._href);
      else openExternal(target._href);
      break;
    }
  }
  return false;
}
const normalFormat = (format) => {
  const lower = String(format).toLowerCase();
  return lower === "text" ? "text/plain" : lower === "url" ? "text/uri-list" : lower;
};

/** One entry of a `DataTransfer`, as the web's `DataTransferItem`. */
class DataTransferItem {
  #owner;
  #value;
  constructor(owner, kind, type, value) {
    this.#owner = owner;
    this.kind = kind;
    this.type = type;
    this.#value = value;
  }

  getAsString(callback) {
    if (this.kind !== "string" || typeof callback !== "function" || this.#owner._mode === "protected") return;
    const value = this.#value;
    queueMicrotask(() => callback(value));
  }

  getAsFile() {
    return this.kind === "file" && this.#owner._mode !== "protected" ? this.#value : null;
  }

  _value() {
    return this.#value;
  }
}

/** The entries of a `DataTransfer`, as the web's `DataTransferItemList`. */
class DataTransferItemList {
  #owner;
  #list = [];
  constructor(owner) {
    this.#owner = owner;
    return new Proxy(this, {
      get: (self, key) => {
        if (typeof key === "string" && /^\d+$/.test(key)) return self.length > Number(key) ? self.#list[Number(key)] : undefined;
        const value = Reflect.get(self, key, self);
        return typeof value === "function" ? value.bind(self) : value;
      },
    });
  }

  get length() {
    return this.#owner._mode === "protected" ? 0 : this.#list.length;
  }

  /** `add(data, type)` for a string, `add(file)` for a file. Read-only data throws. */
  add(data, type) {
    this.#owner._writable();
    if (typeof data === "string") {
      const format = normalFormat(type ?? "");
      if (this.#list.some((item) => item.kind === "string" && item.type === format)) {
        throw formError("NotSupportedError", "The data already holds an item of type " + format);
      }
      const item = new DataTransferItem(this.#owner, "string", format, data);
      this.#list.push(item);
      return item;
    }
    if (data && typeof data === "object") {
      const item = new DataTransferItem(this.#owner, "file", String(data.type ?? "").toLowerCase(), data);
      this.#list.push(item);
      return item;
    }
    throw new TypeError("DataTransferItemList.add takes a string and a type, or a File");
  }

  remove(index) {
    this.#owner._writable();
    if (index >= 0 && index < this.#list.length) this.#list.splice(index, 1);
  }

  clear() {
    this.#owner._writable();
    this.#list.length = 0;
  }

  [Symbol.iterator]() {
    return (this.#owner._mode === "protected" ? [] : this.#list)[Symbol.iterator]();
  }

  _all() {
    return this.#list;
  }
}

/**
 * What a copy, cut, paste or file drag carries, as the web's `DataTransfer`. `new
 * DataTransfer()` is empty and writable. A file drag lists the dragged `paths` in `files`;
 * its `types` is `["Files"]` while they are over the window.
 */
export class DataTransfer {
  #items;
  constructor(paths) {
    // "readwrite", "readonly" (paste, drop) or "protected" (after the event).
    this._mode = "readwrite";
    this._drag = Array.isArray(paths);
    paths ??= [];
    this.#items = new DataTransferItemList(this);
    for (const path of paths) this.#items.add(new DroppedFile(path));
    this.dropEffect = paths.length ? "copy" : "none";
    this.effectAllowed = paths.length ? "copy" : "uninitialized";
  }

  _writable() {
    if (this._mode !== "readwrite") throw formError("InvalidStateError", "The DataTransfer is read-only now");
  }

  get items() {
    return this.#items;
  }

  get types() {
    if (this._mode === "protected") return Object.freeze([]);
    const types = [];
    let files = false;
    for (const item of this.#items._all()) {
      if (item.kind === "string") types.push(item.type);
      else files = true;
    }
    if (files || this._drag) types.push("Files");
    return Object.freeze(types);
  }

  get files() {
    if (this._mode === "protected") return Object.freeze([]);
    return Object.freeze(this.#items._all().filter((item) => item.kind === "file").map((item) => item._value()));
  }

  getData(format) {
    if (this._mode === "protected") return "";
    const type = normalFormat(format);
    const item = this.#items._all().find((each) => each.kind === "string" && each.type === type);
    const value = item ? item._value() : "";
    return type === "text/uri-list" ? (value.split(/\r?\n/).find((line) => line && !line.startsWith("#")) ?? "") : value;
  }

  setData(format, data) {
    if (this._mode !== "readwrite") return;
    const type = normalFormat(format);
    const list = this.#items._all();
    const at = list.findIndex((each) => each.kind === "string" && each.type === type);
    if (at >= 0) list.splice(at, 1);
    this.#items.add(String(data), type);
  }

  clearData(format) {
    if (this._mode !== "readwrite") return;
    const list = this.#items._all();
    const type = format === undefined ? null : normalFormat(format);
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].kind === "string" && (type === null || list[i].type === type)) list.splice(i, 1);
    }
  }

  setDragImage() {}

  // The strings, and the PNG files, to put on the clipboard.
  _entries() {
    const entries = [];
    for (const item of this.#items._all()) {
      if (item.kind === "string") entries.push([item.type, item._value()]);
      else if (item.type === "image/png" && !entries.some(([type]) => type === "image/png")) entries.push(["image/png", item._value()]);
    }
    return entries;
  }
}


let editing;
let preservingRanges=false;
function moveTracked(node,parent,before,visit) {
  const affected=[];
  if (node.parentNode) collectRanges(affected,node.parentNode);
  collectRanges(affected,parent);
  for (const range of affected) visit(range);
  preservingRanges=true;
  try { parent.insertBefore(node,before); }
  finally { preservingRanges=false; }
}
function releaseTemporary(range) {
  if (range._onChange) return;
  untrackRange(range._watchedA,range._live);
  if (range._watchedB!==range._watchedA) untrackRange(range._watchedB,range._live);
}
export function dispatchEvent(event) { return event.target?.dispatchEvent(event) ?? true; }
class EditorEvent {
  constructor(type,init={}) {
    this.type=String(type);
    this.bubbles=!!init.bubbles;
    this.cancelable=!!init.cancelable;
    this.composed=!!init.composed;
    this.defaultPrevented=false;
    this.data=init.data ?? null;
  }
  preventDefault() { if (this.cancelable && !this.passive && !this._inPassive) this.defaultPrevented=true; }
  stopPropagation() { this._stopped=true; }
  stopImmediatePropagation() { this._stopped=this._immediate=true; }
}
export class CompositionEvent extends EditorEvent {
  constructor(type,init={}) {
    super(type,init);
    this.bubbles=init.bubbles ?? true;
    this.composed=init.composed ?? true;
    this.data=init.data ?? "";
  }
}
export class InputEvent extends EditorEvent {
  constructor(type,init={}) {
    super(type,init);
    this.inputType=init.inputType ?? "";
    this.isComposing=!!init.isComposing;
    this.dataTransfer=init.dataTransfer ?? null;
    this._ranges=init.targetRanges ?? [];
  }
  getTargetRanges() { return this._ranges.slice(); }
}
export class DroppedFile {
  constructor(path) {
    this.path = path;
    this.name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
    this.type = "";
  }
}

// `File` where the runtime has one, else a `Blob` with a name.
const FileClass = globalThis.File ?? (globalThis.Blob ? class File extends globalThis.Blob {
  constructor(parts, name, options = {}) {
    super(parts, options);
    this.name = String(name);
    this.lastModified = options.lastModified ?? Date.now();
  }
} : null);

/** A copy, cut or paste, as the web's `ClipboardEvent`. */
const ClipboardBase = globalThis.Event ?? EditorEvent;
export class ClipboardEvent extends ClipboardBase {
  constructor(type, init = {}) {
    super(String(type),init);
    this.clipboardData = init.clipboardData ?? null;
  }
}


globalThis.ClipboardEvent ??= ClipboardEvent;
globalThis.DataTransfer ??= DataTransfer;

function editor() {
  if (!editing) {
    const make=host.createEditing || native("editing")();
    editing=make({CSSStyleDeclaration,DataTransfer,CompositionEvent,InputEvent,MutationObserver,StaticRange,activeElement,comparePoints,
      createElement,createText,createRange,dispatchEvent,editingHostOf,endIn,readStyle:getComputedStyle,
      getSelection,inDocument,indexIn,nativeLineStep,nodeLength,root,rootOf,startIn,stepFrom,moveTracked,releaseTemporary});
  }
  return editing;
}
function keyboardMove(node,key,extend) {
  const forward=key==="ArrowRight" || key==="ArrowDown" || key==="End";
  const granularity=key==="ArrowLeft" || key==="ArrowRight" ? "character" :
    key==="ArrowUp" || key==="ArrowDown" ? "line" : key==="Home" || key==="End" ? "lineboundary" : null;
  if (!granularity || !node.contains(selection.focusNode)) return false;
  selection.modify(extend?"extend":"move",forward?"forward":"backward",granularity);
  return true;
}
export function editingHostOf(node) {
  let host = null;
  for (let it=node; it; it=it.parentNode) {
    if (it.contentEditable==="false") break;
    if (it._editable) host = it;
  }
  return host;
}
export function execCommand(command,_showUI=false,value="") { return editor().execCommand(command,_showUI,value); }
export function queryCommandSupported(name) { return editor().queryCommandSupported(name); }
export function queryCommandEnabled(name) { return editor().queryCommandEnabled(name); }
export function queryCommandIndeterm(name) { return editor().queryCommandIndeterm(name); }
export function queryCommandState(name) { return editor().queryCommandState(name); }
export function queryCommandValue(name) { return editor().queryCommandValue(name); }
function syncEditing(node) {
  node._editable = node.contentEditable==="true" || node.contentEditable==="plaintext-only";
  if (node._editable && host.documentInput) host.documentActive=true;
  if (!node.hasAttribute("tabIndex") && node._kind!==2 && node.localName!=="button")
    host.attribute(node._id,"tabIndex",node._editable ? 0 : null);
  syncMask(node);
}
const bytesOf = (text) => {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
};

// What a prevented copy or cut set, onto the system clipboard.
function writeClipboard(data) {
  const clipboard = globalThis.navigator?.clipboard;
  const entries = data._entries();
  if (!clipboard || entries.length === 0) return;
  const item = {};
  for (const [type, value] of entries) item[type] = value;
  const written = entries.length === 1 && entries[0][0] === "text/plain" || typeof globalThis.ClipboardItem !== "function"
    ? clipboard.writeText(item["text/plain"] ?? "")
    : clipboard.write([new globalThis.ClipboardItem(item)]);
  Promise.resolve(written).catch(reportError);
}

let canceledSpace = null;
host.dispatch = function(kind, target, x, y, extra, cancelable) {
  const node = nodes[target];
  const type = kinds[kind];
  if (!node) return false;
  // Native Silk supplies a structured record. The package host sends packed
  // modifiers followed by the kind-specific numbers and strings.
  const event = new CoreEvent(type,node);
  event.isTrusted = true;
  const packed = typeof extra === "number";
  if (packed) {
    event.shiftKey = !!(extra & 1);
    event.ctrlKey = !!(extra & 2);
    event.altKey = !!(extra & 4);
    event.metaKey = !!(extra & 8);
    if (isPointerKind(kind)) {
      event.pointerId = Math.floor(extra / 256) % 16777216;
      event.pointerType = POINTER_TYPES[(extra >> 4) & 3] ?? "mouse";
      event.isPrimary = !!(extra & 64);
      event._element = Math.floor(extra / 4294967296);
      event.button = cancelable;
      event.detail = arguments[6];
    } else if (kind===6) {
      event.deltaX=cancelable;
      event.deltaY=arguments[6];
      event.deltaZ=event.deltaMode=0;
    } else if (kind===7 || kind===8) {
      event.key=arguments[7];
      event.code=arguments[8];
      event.repeat=!!cancelable;
    } else if (kind===11 || kind===27) {
      event.value=arguments[7];
      event.inputType=arguments[8];
      event.byteSelection=true;
      if (node instanceof RichInput) {
        event.active=cancelable;
        event.marks=arguments[9];
        event.atoms=arguments[10];
      }
      event.backward=x>y;
      event.selectionStart=Math.min(x,y);
      event.selectionEnd=Math.max(x,y);
    } else if (kind===12) {
      event.scrollLeft=x;
      event.scrollTop=y;
    } else if (kind===13) event.bounds={x,y,width:cancelable,height:arguments[6]};
    else if (kind>=19 && kind<=26) {
      if (kind<=22) event.propertyName=arguments[7];
      else event.animationName=arguments[7];
      event.elapsedTime=x;
      event.pseudoElement=arguments[8] ?? "";
    } else if (kind===39) {
      event.navigationType="traverse";
      event.direction=x?"forward":"back";
    }
  } else if (extra) Object.assign(event,extra);
  if (kind>=30 && kind<=33) fillTouch(event,kind,x,y,packed?extra:event.pointerId*256,cancelable??1);
  if (kind===6) { event.deltaZ ??= 0; event.deltaMode ??= 0; }
  if (isPointerKind(kind)) fillPointer(event,kind,event.button??0);
  if (kind===16) for (const pointer of pointers.values()) if (pointer.capture===node) pointer.capture=null;
  if (node._live && node._pointer && isPointerKind(kind)) {
    event.x=event.clientX=x;
    event.y=event.clientY=y;
    return node._pointer(event);
  }
  if (type==="click") {
    if (event.pointerType==="touch" && event.isPrimary) {
      event.x=event.clientX=x;
      event.y=event.clientY=y;
      compatTap(event,node);
    }
    return activate(node,x,y,event);
  }
  if (type==="selectionchange" && host.selection && node._kind!==2) {
    if (x===1) {
      const canceled=send(node,"selectstart",0,0);
      if (canceled) {
        selection.removeAllRanges();
        void selection.rangeCount;
      }
      return canceled;
    }
    return send(node,"selectionchange",0,0,{bubbles:false,cancelable:false});
  }
  if (kind>=34 && kind<=36) {
    const data=new DataTransfer();
    if (type==="paste") {
      if (arguments[7]) data.setData("text/plain",arguments[7]);
      if (arguments[8]) data.setData("text/html",arguments[8]);
      if (arguments[9]) {
        const bytes = bytesOf(arguments[9]);
        data.items.add(FileClass ? new FileClass([bytes],"image.png",{type:"image/png"}) :
          {name:"image.png",type:"image/png",size:bytes.length,arrayBuffer:async()=>bytes.buffer});
      }
      data._mode="readonly";
    }
    try {
      const blocked=!node.dispatchEvent(new ClipboardEvent(type,{bubbles:true,cancelable:true,composed:true,clipboardData:data}));
      if (type==="paste") {
        if (!blocked && node._editable) editor().paste(node,data);
      } else if (blocked) writeClipboard(data);
      return blocked;
    } finally { data._mode="protected"; }
  }
  if (type==="beforeinput") {
    const message=extra && typeof extra==="object" ? extra : {inputType:arguments[8],data:arguments[7]};
    const data=message.data??message.value??"";
    if (node._editable) return editor().edit(node,message.inputType,data);
    return !node.dispatchEvent(new InputEvent(type,{bubbles:true,cancelable:true,composed:true,inputType:message.inputType,data}));
  }
  extra = event;
  const prevented = send(node,type,x,y,event);
  if (isPointerKind(kind)) {
    if (event.pointerType==="touch") {
      if (kind===0 && event.isPrimary) mutedTap=prevented ? event.pointerId : null;
      return false;
    }
    if (compatMouse(kind,event,node) && kind===0) return true;
  }
  if (type === "keydown" && extra?.key === " ") canceledSpace = prevented ? node : null;
  if (type === "keyup" && extra?.key === " ") {
    const canceled = canceledSpace === node;
    canceledSpace = null;
    if (canceled) return true;
  }
  if (prevented) return true;
  if (type==="keydown" && node._editable && keyboardMove(node,extra.key,extra.shiftKey)) return true;
  if (type === "keydown" && node._onKey && node._onKey(extra.key)) return true;
  if (!host.selection && !host.documentInput) defaultPointer(type, node, x);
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

// The tree names font family lists by number: each `fontFamily` text is defined once, as a
// list of its own. The numbers start high, clear of the lists a host defines, and stay
// small enough to be exact in the 32-bit float a style value is.
const FAMILIES = new Map();
let nextFamily = 0x10000;

function familyOf(names) {
  let id = FAMILIES.get(names);
  if (id === undefined) {
    id = nextFamily++;
    FAMILIES.set(names, id);
    host.fontFamily(id, names);
  }
  return String(id);
}

export class CSSStyleDeclaration {
  constructor(node, state) { this._node = node; this._state = state; this._text = ""; }
  _commit(text, name, fromAttribute=false) {
    if (this._text === text) return;
    if (!fromAttribute && this._state===0) {
      if (attributeObservers) mutation(this._node,"attributes",attributeSubtrees,"style",this._node.getAttribute("style"));
      this._node._attrs.style=text;
    }
    this._text = text;
    if (!host.nodeObjects && host.fontFamily) {
      // The package ABI accumulates declarations. Silk hosts consume the
      // complete block directly and avoid this extra serialization.
      const next=Object.create(null);
      const length=this.length;
      for (let i=0; i<length; i++) {
        const key=this.item(i);
        const value=this.getPropertyValue(key);
        const priority=this.getPropertyPriority(key);
        next[key]=(key==="font-family" ? familyOf(value) : value)+(priority?" !important":"");
      }
      const old=this._sent;
      const removed=old && Object.keys(old).some(key=>!(key in next));
      if (removed) host.clearStyle(this._node._id,this._state);
      let css="";
      for (const key of Object.keys(next)) {
        if (!removed && old && old[key]===next[key]) continue;
        css+=key+":"+next[key]+";";
      }
      this._sent=next;
      if (css) host.style(this._node._id,css,this._state);
      return;
    }
    if (!scopedSheets && text.indexOf("var(") >= 0) { scopedSheets = true; refresh(); }
    if (name && registrations[name] && registrations[name].inherits === false) {
      host.localStyle(this._node._id, text, this._state);
    } else if (text) host.style(this._node._id, text, this._state);
    else host.clearStyle(this._node._id, this._state);
  }
  get(name) { return this.getPropertyValue(cssName(name)); }
  get cssText() {
    if (!this._sent) return this._text;
    let css="";
    for (const key of Object.keys(this._sent)) {
      css+=(css?" ":"")+key+": "+this.getPropertyValue(key)+(this.getPropertyPriority(key)?" !important":"")+";";
    }
    return css;
  }
  replace(properties) { this.cssText=""; this.set(properties); }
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

const CLASS_SPACE = /[\t\n\f\r ]/;
function classToken(value) {
  const token = String(value);
  if (!token || CLASS_SPACE.test(token)) {
    const error = new Error(!token ? "A class token cannot be empty" : "A class token cannot contain whitespace");
    error.name = !token ? "SyntaxError" : "InvalidCharacterError";
    throw error;
  }
  return token;
}

/** A live token list backed by the node's class attribute. */
// `element.dataset`: a DOMStringMap over the `data-*` attributes, `fooBar` for `data-foo-bar`.
function datasetOf(element) {
  const attribute = (key) => typeof key === "string" && !/-[a-z]/.test(key) ? "data-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()) : null;
  const keys = () => element.getAttributeNames().filter((name) => name.startsWith("data-")).map((name) => name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()));
  return new Proxy(Object.create(null), {
    get(_, key) {
      const name = attribute(key);
      return name === null ? undefined : element.getAttribute(name) ?? undefined;
    },
    set(_, key, value) {
      const name = attribute(key);
      if (name === null) throw new (globalThis.DOMException ?? Error)("'" + String(key) + "' is not a valid dataset name", "SyntaxError");
      element.setAttribute(name, String(value));
      return true;
    },
    deleteProperty(_, key) {
      const name = attribute(key);
      if (name !== null) element.removeAttribute(name);
      return true;
    },
    has(_, key) {
      const name = attribute(key);
      return name !== null && element.hasAttribute(name);
    },
    ownKeys: keys,
    getOwnPropertyDescriptor(_, key) {
      const name = attribute(key);
      const value = name === null ? null : element.getAttribute(name);
      return value === null ? undefined : { value, writable: true, enumerable: true, configurable: true };
    },
  });
}

export class ClassList {
  #node;
  constructor(node) { this.#node = node; }
  #tokens() {
    const tokens=[];
    for (const part of this.value.split(/[\t\n\f\r ]+/)) if (part && !tokens.includes(part)) tokens.push(part);
    return tokens;
  }
  #write(tokens) { this.#node.className = tokens.join(" "); }
  get value() { return this.#node.className; }
  set value(value) { this.#node.className = value; }
  get length() { return this.#tokens().length; }
  item(index) { return this.#tokens()[Number(index) >>> 0] ?? null; }
  contains(token) { return this.#tokens().includes(classToken(token)); }
  add(...values) {
    const tokens = values.map(classToken);
    const next=this.#tokens();
    for (const token of tokens) if (!next.includes(token)) next.push(token);
    this.#write(next);
  }
  remove(...values) {
    const tokens = values.map(classToken);
    this.#write(this.#tokens().filter((token) => !tokens.includes(token)));
  }
  toggle(value, force) {
    const token = classToken(value);
    const present = this.contains(token);
    const wanted = force === undefined ? !present : !!force;
    if (wanted && !present) this.add(token);
    else if (!wanted && present) this.remove(token);
    return wanted;
  }
  replace(oldValue, newValue) {
    const oldToken = classToken(oldValue), newToken = classToken(newValue);
    const tokens = this.#tokens(), index = tokens.indexOf(oldToken);
    if (index === -1) return false;
    if (oldToken !== newToken) {
      if (tokens.includes(newToken)) tokens.splice(index, 1);
      else tokens[index] = newToken;
    }
    this.#write(tokens);
    return true;
  }
  values() { return this.#tokens().values(); }
  keys() { return this.#tokens().keys(); }
  entries() { return this.#tokens().entries(); }
  forEach(callback, thisArg) { this.#tokens().forEach((value, index) => callback.call(thisArg, value, index, this)); }
  [Symbol.iterator]() { return this.values(); }
  toString() { return this.value; }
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
  if (!child || child.contains(parent) || parent.nodeType===3) throw formError("HierarchyRequestError","Cannot insert a node into its own subtree or into a text node");
  if (before && before.parentNode!==parent) throw formError("NotFoundError","not a child");
  if (child===before) before=child.nextSibling;
  if (child.nodeType===11) {
    for (const member of child.childNodes.slice()) include(parent,member,before);
    return child;
  }
  const old = child.parentNode;
  if (old) {
    if (!preservingRanges && (old._rangeRefs || child._rangeBranch)) removingRanges(child,old);
    if (childObservers) mutation(old,"childList",childSubtrees,null,null,null,child,child.previousSibling,child.nextSibling);
    old.childNodes.splice(old.childNodes.indexOf(child),1);
  }
  child.parentNode = parent;
  if (child._rangeBranch) markRangeAncestors(parent);
  if (before) {
    const index = parent.childNodes.indexOf(before);
    const list=parent.childNodes;
    list.splice(index,0,child);
    if (!preservingRanges && parent._rangeRefs) visitRanges(parent,null,r=>r._inserted(parent,index));
    if (childObservers) mutation(parent,"childList",childSubtrees,null,null,child,null,list[index-1],before);
    host.insertBefore(parent._id, child._id, before._id);
  } else {
    parent.childNodes.push(child);
    if (childObservers) mutation(parent,"childList",childSubtrees,null,null,child,null,parent.childNodes[parent.childNodes.length-2]);
    host.append(parent._id, child._id);
  }
  if (styleElements.length) stylesChanged();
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

function ariaName(name) {
  if (name.startsWith("aria-")) return name.slice(5).toLowerCase();
  if (name.length > 4 && name.startsWith("aria") && name[4] >= "A" && name[4] <= "Z") return name.slice(4).toLowerCase();
  return null;
}

const unknownRoles = [];
function attributeName(name) {
  if (name==="className") return "class";
  if (name==="tabindex") return "tabIndex";
  if (!name.startsWith("aria")) return name;
  const aria=ariaName(name);
  return aria===null ? name : "aria-"+aria;
}
const kindNames = ["box","text","input","image","svg","canvas"];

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
    if (host.nodeObjects) host.create(this._id, kind, this);
    else host.create(this._id, kind);
    if (tag === "label" || kind === 2) syncMask(this);
    if (tag === "button") {
      host.attribute(this._id, "element", tag);
      this.tabIndex = 0;
    }
  }
  get nodeId() { return this._id; }
  get kind() { return kindNames[this._kind]; }
  get dataset() { return this._dataset ??= datasetOf(this); }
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
  get adoptedStyleSheets() { return adoptedList(this); }
  set adoptedStyleSheets(value) { assignAdopted(this,Array.from(value)); }
  get tagName() { return this._svg ? this.localName : this.localName.toUpperCase(); }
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
    const copy=this instanceof RichInput ? this._shallowClone() : this.nodeType===11 ? createDocumentFragment() : this._svg ? createSvgElement(this.localName) :
      createElement(this.localName,this._kind===2 && this.constructor!==Input ? { type:this.type } : undefined);
    for (const key of this.getAttributeNames()) copy.setAttribute(key,this._attrs[key]);
    if (this.style.cssText && this.style.cssText!==copy.style.cssText) copy.style.cssText=this.style.cssText;
    if (this._kind===2) {
      if (this._hasValue && this.type!=="file" && !(this instanceof RichInput)) copy.value=this.value;
      if (this._checked!==undefined) copy.checked=this.checked;
    }
    for (let state=1; state<this._looks.length; state++) {
      if (this._looks[state]) copy._looks[state]=new CSSStyleDeclaration(copy,state);
      if (this._looks[state]) copy._looks[state].cssText=this._looks[state].cssText;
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
  set data(value) { this._setData(value); }
  _setData(value) {
    const text = value == null ? "" : String(value);
    if (textObservers && this.nodeType===3 && text!==this._data)
      mutation(this,"characterData",textSubtrees,null,this._data);
    if (this._kind===2 && this._data !== text) {
      this._selectionStart=this._selectionEnd=text.length;
      this._direction="forward";
    }
    this._data = text;
    host.setText(this._id, text);
    if (styleElements.length && this.parentNode instanceof StyleElement) stylesChanged();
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
  get dir() { return this._attrs.dir ?? ""; }
  set dir(value) { this.setAttribute("dir",value); }
  get title() { return this.getAttribute("title") ?? ""; }
  set title(value) { this.setAttribute("title",value); }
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
    name = attributeName(name);
    if (value === null) { this.removeAttribute(name); return; }
    const text = String(value);
    if (name==="href") { this._href=text; syncMask(this); }
    if (attributeObservers && this.getAttribute(name)!==text)
      mutation(this,"attributes",attributeSubtrees,name==="tabIndex" ? "tabindex" : name,this.getAttribute(name));
    if (name === "precedence" || name === "blocking") { this._attrs[name] = text; return; }
    if (name === "style") this.style._commit(native(100,text),null,true);
    const known = host.attribute(this._id, name, name === "tabIndex" ? Number(value) : text);
    if (name === "role" && known === false && !unknownRoles.includes(text)) {
      unknownRoles.push(text);
      console.warn("the tree has no role '" + text + "': it is ignored");
    }
    this._attrs[name] = text;
    if (name==="value" && this._kind===2 && !this._hasValue && this.type!=="checkbox" && this.type!=="radio") this.data=text;
    if (name === "type" && this.localName === "input") syncMask(this);
    if (name === "contenteditable") syncEditing(this);
    if (name==="checked" && this._checked!==undefined) host.attribute(this._id,"checked",this._checked ? "" : null);
    syncValidity(this,name);
    if (this._kind === 3 && name === "src" && host.imageSource) host.imageSource(this,this.src);
  }
  getAttribute(name) { return this._attrs[attributeName(name)] ?? null; }
  hasAttribute(name) { return this._attrs[attributeName(name)] !== undefined; }
  removeAttribute(name) {
    name=attributeName(name);
    if (!this.hasAttribute(name)) return;
    if (name==="href") { this._href=""; syncMask(this); }
    if (attributeObservers) mutation(this,"attributes",attributeSubtrees,name==="tabIndex" ? "tabindex" : name,this.getAttribute(name));
    delete this._attrs[name];
    if (name === "precedence" || name === "blocking") return;
    if (name === "style") this.style._commit("",null,true);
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
  /** Joins adjacent text children and drops empty ones, in the whole subtree. */
  normalize() {
    for (let node = this.firstChild; node; ) {
      if (node.nodeType !== 3) {
        node.normalize();
        node = node.nextSibling;
        continue;
      }
      let next = node.nextSibling;
      if (node.length === 0) {
        node.remove();
        node = next;
        continue;
      }
      let joined = "";
      for (let sibling = next; sibling?.nodeType === 3; sibling = sibling.nextSibling) joined += sibling.data;
      let length = node.length;
      node.replaceData(length, 0, joined);
      for (let current = next; current?.nodeType === 3; current = current.nextSibling) {
        const index = indexIn(current);
        if (current._rangeRefs || this._rangeRefs) visitRanges(current,this,(range) => range._joined(current, node, length, index));
        length += current.length;
      }
      while (next?.nodeType === 3) {
        const after = next.nextSibling;
        next.remove();
        next = after;
      }
      node = next;
    }
  }

  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  compareDocumentPosition(other) {
    if (other===this) return 0;
    if (rootOf(other)!==rootOf(this)) return 33 | (this._id<other._id ? 4 : 2);
    if (this.contains(other)) return 20;
    if (other.contains(this)) return 10;
    return treeOrder(this,other)<0 ? 4 : 2;
  }
  before(...items) {
    const parent=this.parentNode;
    if (!parent) return;
    let previous=this.previousSibling;
    while (previous && items.includes(previous)) previous=previous.previousSibling;
    const next=previous?previous.nextSibling:parent.firstChild;
    for (const item of items) include(parent,item,next);
  }
  after(...items) {
    const parent=this.parentNode;
    if (!parent) return;
    let next=this.nextSibling;
    while (next && items.includes(next)) next=next.nextSibling;
    for (const item of items) include(parent,item,next);
  }
  replaceWith(...items) {
    const parent=this.parentNode;
    if (!parent) return;
    this.after(...items);
    if (this.parentNode===parent && !items.includes(this)) this.remove();
  }
  _adjacent(position,child) {
    switch (String(position).toLowerCase()) {
      case "beforebegin": return this.parentNode?.insertBefore(child,this) ?? null;
      case "afterbegin": return this.insertBefore(child,this.firstChild);
      case "beforeend": return this.appendChild(child);
      case "afterend": return this.parentNode?.insertBefore(child,this.nextSibling) ?? null;
      default: throw domError("SyntaxError","Invalid insertion position");
    }
  }
  insertAdjacentElement(position,child) { return this._adjacent(position,child); }
  insertAdjacentText(position,value) { this._adjacent(position,createText(String(value))); }
  insertAdjacentHTML(position,markup) {
    const fragment=createDocumentFragment();
    try {
      parseHTML(String(markup),fragment);
      this._adjacent(position,fragment);
    } finally { fragment.destroy(); }
  }
  attachShadow(init) {
    if (this._shadowRoot) throw domError("NotSupportedError","An element can only have one shadow root");
    if (init?.mode!=="open" && init?.mode!=="closed") throw new TypeError("Expected an open or closed shadow root");
    const shadow=createDocumentFragment();
    shadow.mode=init.mode;
    shadow.host=this;
    this._shadowRoot=shadow;
    return shadow;
  }
  get shadowRoot() { return this._shadowRoot?.mode==="open" ? this._shadowRoot : null; }
  _syncMask() { syncMask(this); }
  appendChild(child) { return include(this, child, null); }
  insertBefore(child, before) { return include(this, child, before); }
  append(...children) { for (const child of children) this.appendChild(child); }
  prepend(...children) { const before = this.firstChild; for (const child of children) include(this, child, before); }
  removeChild(child) {
    if (child.parentNode !== this) throw new TypeError("not a child");
    if (this._rangeRefs || child._rangeBranch) removingRanges(child,this);
    if (childObservers) mutation(this,"childList",childSubtrees,null,null,null,child,child.previousSibling,child.nextSibling);
    this.childNodes.splice(this.childNodes.indexOf(child),1);
    child.parentNode = null;
    host.remove(child._id);
    if (styleElements.length) stylesChanged();
    return child;
  }
  replaceChild(child,old) {
    if (old.parentNode!==this) throw formError("NotFoundError","not a child");
    if (old===child) return old;
    if (child.contains(this)) throw formError("HierarchyRequestError","invalid replacement");
    const next=old.nextSibling;
    const before=next===child ? child.nextSibling : next;
    this.removeChild(old);
    this.insertBefore(child,before);
    return old;
  }
  replaceChildren(...children) {
    while (this.lastChild) this.removeChild(this.lastChild);
    this.append.apply(this, children);
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  destroy() {
    if (this === rootNode) unmount();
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
  setPointerCapture(pointerId) {
    const pointer = pointers.get(pointerId);
    if (!pointer) throw domError("NotFoundError", `no active pointer with id ${pointerId}`);
    if (!pointer.buttons) return;
    pointer.capture = this;
    if (pointer.primary) host.capture(this.nodeId);
  }

  releasePointerCapture(pointerId) {
    const pointer = pointers.get(pointerId);
    if (!pointer) throw domError("NotFoundError", `no active pointer with id ${pointerId}`);
    if (pointer.capture !== this) return;
    pointer.capture = null;
    if (pointer.primary) host.capture(0);
  }

  hasPointerCapture(pointerId) {
    return pointers.get(pointerId)?.capture === this;
  }
  look(state) {
    const index = ["base", "hover", "active", "focus", "focusVisible", "starting"].indexOf(state);
    if (index <= 0) return this.style;
    if (!this._looks[index]) this._looks[index] = new CSSStyleDeclaration(this, index);
    return this._looks[index];
  }
  dispatchEvent(event) {
    if (!event || !event.type) throw new TypeError("expected an event");
    if (event instanceof CoreEvent || event instanceof EditorEvent || "_stopped" in event) event.target = this;
    else adopt(event,this);
    return propagate(event);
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
    if (!nodes[this._id]) return;
    const cap = capture(options);
    this._handlers = this._handlers.filter(h => h.type !== type || h.fn !== fn || h.capture !== cap);
    syncMask(this);
  }
  _togglePopover(open) {
    if (!this.hasAttribute("popover")) throw domError("NotSupportedError","Expected a popover element");
    if (!!this._popoverOpen===open) return;
    const state={oldState:open?"closed":"open",newState:open?"open":"closed"};
    if (send(this,"beforetoggle",0,0,{...state,bubbles:false,cancelable:open})) return;
    this._popoverOpen=open;
    send(this,"toggle",0,0,{...state,bubbles:false,cancelable:false});
  }
  showPopover() { this._togglePopover(true); }
  hidePopover() { this._togglePopover(false); }
  togglePopover(force) { this._togglePopover(force===undefined?!this._popoverOpen:!!force); return this._popoverOpen; }
  matches(selector) {
    if (selector===":modal") return !!this._modal;
    if (selector===":popover-open") return !!this._popoverOpen;
    return native(106,this,selector,this);
  }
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

// Character offsets exposed to scripts count UTF-16 code units.
function clampIndex(value, length) {
  const number = Math.trunc(Number(value)) || 0;
  return Math.min(Math.max(number, 0), length);
}
function utf8Offset(text, end) {
  let length=0;
  for (let i=0;i<end;i++) {
    const code=text.codePointAt(i);
    length+=code<128 ? 1 : code<2048 ? 2 : code<65536 ? 3 : 4;
    if (code>65535) i++;
  }
  return length;
}

export class Input extends Node {
  constructor(tag="input") {
    super(2,tag);
    this._selectionStart=this._selectionEnd=0;
    this._direction="forward";
  }
  get selectionStart() { return this._selectionStart; }
  get selectionEnd() { return this._selectionEnd; }
  get selectionDirection() { return this._direction; }
  set selectionStart(value) { this.setSelectionRange(value,Math.max(value,this._selectionEnd),this._direction); }
  set selectionEnd(value) { this.setSelectionRange(this._selectionStart,value,this._direction); }
  set selectionDirection(value) { this.setSelectionRange(this._selectionStart,this._selectionEnd,value); }
  setSelectionRange(start,end,direction="none") {
    const text=this.value;
    end=clampIndex(end,text.length);
    start=Math.min(clampIndex(start,text.length),end);
    this._selectionStart=start;
    this._selectionEnd=end;
    this._direction=direction==="backward" ? direction : "forward";
    if (!host.select) return;
    // Silk's native editor converts UTF-16 units itself. The package ABI
    // receives anchor and focus in UTF-8 bytes.
    if (!host.nodeObjects) {
      start=utf8Offset(text,start);
      end=utf8Offset(text,end);
    }
    if (direction==="backward") host.select(this._id,end,start);
    else host.select(this._id,start,end);
  }
  select() { this.setSelectionRange(0,this.value.length); };
  setRangeText(replacement,start,end,mode="preserve") {
    replacement = String(replacement);
    const text = this.value;
    let left = this.selectionStart || 0, right = this.selectionEnd || 0;
    if (start === undefined) { start = left; end = right; }
    else if (end === undefined) throw new TypeError("setRangeText needs both start and end");
    else if (Number(start)>Number(end)) throw domError("IndexSizeError","start is after end");
    start = clampIndex(start,text.length);
    end = clampIndex(end,text.length);
    const next = start + replacement.length;
    if (mode === "select") { left=start;right=next; }
    else if (mode === "start") left=right=start;
    else if (mode === "end") left=right=next;
    else {
      if (left>end) left+=next-end;
      else if (left>start) left=start;
      if (right>end) right+=next-end;
      else if (right>start) right=next;
    }
    const direction = this.selectionDirection;
    if (this._replace) this._replace(start,end,replacement);
    else this.value = text.slice(0,start)+replacement+text.slice(end);
    this.setSelectionRange(left,right,direction);
  };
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
  return htmlFragment ??= (host.createHTML || native("html")())(createElement,createText,createSvgElement);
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
  get data() { return this._data; }
  set data(value) {
    if (this._rangeRefs) this.replaceData(0,this.length,value??"");
    else this._setData(value);
  }
  substringData(offset, count) {
    offset = offset >>> 0;
    if (offset > this._data.length) throw formError("IndexSizeError", "the offset is past the end of the text");
    return this._data.substring(offset, offset + (count >>> 0));
  }

  appendData(data) {
    this.replaceData(this._data.length, 0, data);
  }

  insertData(offset, data) {
    this.replaceData(offset, 0, data);
  }

  deleteData(offset, count) {
    this.replaceData(offset, count, "");
  }

  replaceData(offset, count, data) {
    offset = offset >>> 0;
    count = count >>> 0;
    data = String(data);
    const old = this._data;
    if (offset > old.length) throw formError("IndexSizeError", "the offset is past the end of the text");
    if (offset + count > old.length) count = old.length - offset;
    if (this._rangeRefs) visitRanges(this,null,(range) => range._replaced(this, offset, count, data.length));
    const value = old.slice(0, offset) + data + old.slice(offset + count);
    if (value === old && value !== "") return;
    this._data = value;
    host.setText(this._id,value);
    if (styleElements.length && this.parentNode instanceof StyleElement) stylesChanged();
    if (textObservers) mutation(this,"characterData",textSubtrees,null,old);
  }

  /** Splits at `offset`: this keeps the text before it, and a new next sibling the rest. */
  splitText(offset) {
    offset = offset >>> 0;
    const length = this._data.length;
    if (offset > length) throw formError("IndexSizeError", "the offset is past the end of the text");
    const rest = new Text(this._data.slice(offset));
    const parent = this.parentNode;
    if (parent) {
      parent.insertBefore(rest, this.nextSibling);
      const index = indexIn(this);
      if (this._rangeRefs || parent._rangeRefs) visitRanges(this,parent,(range) => range._split(this, rest, offset, parent, index));
    }
    this.replaceData(offset, length - offset, "");
    return rest;
  }
}
export function createText(data="") { return new Text(data); }
export class LineBreak extends Node {
  constructor() {
    super(1,"br");
    this.nodeType=1;
    host.setText(this._id,"\u2028");
  }
  get textContent() { return ""; }
  set textContent(_text) {}
}
// Addresses as image resources, shared and freed as markup is. The tree keeps a load state per
// number, so these count from 1. The loader tells an SVG file from a bitmap by itself.
const ADDRESSES = new Map();
let nextAddress = 1;

function holdAddress(url) {
  let entry = ADDRESSES.get(url);
  if (!entry) {
    entry = { id: nextAddress++, count: 0 };
    ADDRESSES.set(url, entry);
    host.load(entry.id, url, false);
  }
  entry.count++;
  return entry.id;
}

function dropAddress(url) {
  const entry = ADDRESSES.get(url);
  if (entry && --entry.count === 0) {
    ADDRESSES.delete(url);
    host.release(entry.id);
  }
}

export class Image extends Node {
  setAttribute(name,value) {
    if (!host.nodeObjects && host.load && name==="src") {
      const url=value==null ? "" : String(value);
      if (this._address===url) return;
      if (this._address) dropAddress(this._address);
      this._address=url;
      this._attrs.src=url;
      host.source(this._id,url?holdAddress(url):0);
      return;
    }
    super.setAttribute(name,value);
    if (name==="alt" && !host.nodeObjects) host.attribute(this._id,"label",value);
  }
  removeAttribute(name) {
    if (name==="src" && this._address) { this.setAttribute(name,""); delete this._attrs.src; }
    else super.removeAttribute(name);
  }
  destroy() {
    if (this._address) dropAddress(this._address);
    this._address="";
    super.destroy();
  }
  constructor(src="") { super(3,"img"); if (src) this.src=src; }
  get currentSrc() { return this.src; }
}
function cssTextOf(properties) {
  let css = "";
  for (const name of Object.keys(properties ?? {})) {
    const value = properties[name];
    if (value === null || value === undefined || value === "") continue;
    css += cssName(name) + ":" + cssValue(cssName(name), value) + ";";
  }
  return css;
}

/** Where an atom sits in a rich input's text: U+FFFC OBJECT REPLACEMENT CHARACTER. */
export const OBJECT = "\ufffc";

/**
 * A rich text field: styled runs (marks) and inline atoms (mentions, chips) over the text the
 * user edits, with the caret, selection, undo and input method composition of `Input`.
 *
 * Its `document` is `{ text, marks, atoms }`. Each atom sits in `text` as one `OBJECT`
 * character, so the caret steps over it as one unit; `atoms` lists them in text order as
 * `{ kind, label, data }`. `marks` lists `{ start, end, marks }` spans with mark names.
 * Offsets here, in `selectionStart` and in `insertAtom`, are string indices.
 */
export class RichInput extends Input {
  #markBits = new Map();
  #markNames = [];
  #kinds = new Map();
  #kindNames = [];
  #document = { text: "", marks: [], atoms: [] };

  constructor() {
    super();
    /** The marks text typed at the caret gets, as of the last change. */
    this.activeMarks = [];
    this._markStyles=[];
    this._atomStyles=[];
  }

  #bit(name) {
    let bit = this.#markBits.get(name);
    if (bit === undefined) {
      bit = this.#markNames.length;
      if (bit >= 32) throw new RangeError("a rich input has at most 32 marks");
      this.#markBits.set(name, bit);
      this.#markNames.push(name);
    }
    return bit;
  }

  #kind(name) {
    let kind = this.#kinds.get(name);
    if (kind === undefined) {
      kind = this.#kindNames.length;
      this.#kinds.set(name, kind);
      this.#kindNames.push(name);
    }
    return kind;
  }

  #names(bits) {
    const names = [];
    for (let bit = 0; bit < this.#markNames.length; bit++) if (bits & (1 << bit)) names.push(this.#markNames[bit]);
    return names;
  }

  /** What text with mark `name` looks like: properties as `style.set` takes them. */
  defineMark(name, style) {
    const bit=this.#bit(name);
    const css=cssTextOf(style);
    this._markStyles[bit]=css;
    host.mark?.(this.nodeId,bit,css);
  }

  /** What atoms of `kind` look like: the inline block holding the label. */
  defineAtom(kind, style) {
    const id=this.#kind(kind);
    const css=cssTextOf(style);
    this._atomStyles[id]=css;
    host.atomStyle?.(this.nodeId,id,css);
  }

  get document() {
    return this.#document;
  }

  _shallowClone() {
    const copy = new RichInput();
    for (let i=0;i<this.#markNames.length;i++) {
      const bit=copy.#bit(this.#markNames[i]);
      copy._markStyles[bit]=this._markStyles[i];
      if (this._markStyles[i]) host.mark?.(copy.nodeId,bit,this._markStyles[i]);
    }
    for (let i=0;i<this.#kindNames.length;i++) {
      const kind=copy.#kind(this.#kindNames[i]);
      copy._atomStyles[kind]=this._atomStyles[i];
      if (this._atomStyles[i]) host.atomStyle?.(copy.nodeId,kind,this._atomStyles[i]);
    }
    copy.document = this.#document;
    return copy;
  }

  /** Replaces the document. The caret goes to the end and the undo history is forgotten. */
  set document(document) {
    const text = String(document?.text ?? "");
    const marks = (document?.marks ?? []).map((span) => ({ start: span.start, end: span.end, marks: [...span.marks] }));
    const atoms = (document?.atoms ?? []).map((atom) => ({ kind: atom.kind, label: String(atom.label ?? ""), data: atom.data ?? "" }));
    this.#document = { text, marks, atoms };
    this._hasValue=true;
    if (!host.richText) {
      this.data = text;
      return;
    }
    let packedMarks = "";
    for (const span of marks) {
      let bits = 0;
      for (const name of span.marks) bits |= 1 << this.#bit(name);
      packedMarks += utf8Offset(text, span.start) + "," + utf8Offset(text, span.end) + "," + (bits >>> 0) + ";";
    }
    let packedAtoms = "";
    for (const atom of atoms) packedAtoms += this.#packAtom(atom);
    host.richText(this.nodeId, text, packedMarks, packedAtoms);
    this._data=text;
    this._selectionStart=this._selectionEnd=text.length;
  }

  #packAtom(atom) {
    return this.#kind(atom.kind) + "\0" + String(atom.label ?? "") + "\0" + String(atom.data ?? "") + "\0";
  }

  /** Turns mark `name` on or off over the selection, or for the text typed next. */
  format(name, on = true) {
    const bit=this.#bit(name);
    if (host.format) return host.format(this.nodeId,bit,!!on);
    const start=this.selectionStart, end=this.selectionEnd;
    const update=names=>on ? (names.includes(name) ? names : [...names,name]) : names.filter(n=>n!==name);
    this.activeMarks=update(this.activeMarks);
    if (start===end) return;
    const spans=[];
    let cursor=start;
    for (const span of this.document.marks) {
      if (span.end<=start || span.start>=end) { spans.push(span); continue; }
      if (span.start<start) spans.push({...span,end:start});
      if (on && span.start>cursor) spans.push({start:cursor,end:span.start,marks:[name]});
      const names=update(span.marks);
      if (names.length) spans.push({start:Math.max(start,span.start),end:Math.min(end,span.end),marks:names});
      if (span.end>end) spans.push({...span,start:end});
      cursor=Math.max(cursor,span.end);
    }
    if (on && cursor<end) spans.push({start:cursor,end,marks:[name]});
    this.document.marks=spans.sort((a,b)=>a.start-b.start);
  }

  /** Turns mark `name` off where the caret's text has it, on where it does not. */
  toggleMark(name) {
    this.format(name, !this.activeMarks.includes(name));
  }

  /** Replaces the text from `start` to `end` with `atom` (`{ kind, label, data }`). */
  insertAtom(start, end, atom) {
    const text = this.#document.text;
    start=clampIndex(start,text.length);
    end=Math.max(start,clampIndex(end,text.length));
    if (host.insertAtom) return host.insertAtom(this.nodeId,utf8Offset(text,start),utf8Offset(text,end),this.#packAtom(atom));
    this._replace(start,end,OBJECT,atom);
    this.setSelectionRange(start+1,start+1);
  }

  // Marks around the range stay, shifted; the replacement takes none. Atoms in the range go,
  // and OBJECT characters in the replacement become U+FFFD, since they would name no atom.
  _replace(start, end, replacement, atom, fromHost=false) {
    const { text, marks, atoms } = this.#document;
    if (!atom) replacement = replacement.replaceAll(OBJECT, "\ufffd");
    const delta = replacement.length - (end - start);
    const shift = (index, inside) => (index <= start ? index : index >= end ? index + delta : inside);
    const spans = [];
    for (const span of marks) {
      const from = shift(span.start, start + replacement.length);
      const to = shift(span.end, start);
      if (to > from) spans.push({ start: from, end: to, marks: span.marks });
    }
    let before = 0;
    let inside = 0;
    for (let i = 0; i < end; i++) {
      if (text[i] !== OBJECT) continue;
      if (i < start) before++;
      else inside++;
    }
    const kept = atoms.slice(0, before).concat(atoms.slice(before + inside));
    if (atom) kept.splice(before,0,atom);
    const next={text:text.slice(0,start)+replacement+text.slice(end),marks:spans,atoms:kept};
    if (fromHost) this.#document=next;
    else this.document=next;
  }

  _changed(value,start,end,inserted,marks,atoms,active) {
    if (marks === undefined) {
      this._replace(start,end,inserted,undefined,true);
      return;
    }
    const spans = [];
    for (const part of String(marks).split(";")) {
      if (!part) continue;
      const [start, end, bits] = part.split(",").map(Number);
      spans.push({ start: scriptOffset(value, start), end: scriptOffset(value, end), marks: this.#names(bits) });
    }
    const list = [];
    const fields = String(atoms ?? "").split("\0");
    for (let i = 0; i + 2 < fields.length; i += 3) {
      list.push({ kind: this.#kindNames[Number(fields[i])] ?? Number(fields[i]), label: fields[i + 1], data: fields[i + 2] });
    }
    this.#document = { text: value, marks: spans, atoms: list };
    this.activeMarks = this.#names(active ?? 0);
  }

  _selected(active) {
    this.activeMarks = this.#names(active ?? 0);
  }
}

/** A rich text field with `style` as its base look. */
export function createRichInput(style) {
  const input = new RichInput();
  if (style) input.style.set(style);
  return input;
}

export function createInput(style) { const node = new Input("input"); node.style.set(style); return node; }
export function createElement(tag, options) {
  tag = tag.toLowerCase();
  if (tag === "br") return new LineBreak();
  if (tag === "style") return new StyleElement();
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
  if (kind === "icon") throw new TypeError("no node kind 'icon'");
  if (kind === "svg") return createSvgElement("svg");
  if (kind === "richinput") return createRichInput();
  if (kind === "box") return createBox();
  if (kind === "text") return createText();
  if (kind === "image") return createElement("img");
  return createElement(kind);
}
// Hosts accepting SVG mutation records keep shape IDs separate from the
// node table. Silk retains the actual nodes and renders them in Markup.
function wireSvg() {
  const NO_CHILDREN = [];
  // Inline SVG markup as icon resources: identical markup shares one, freed when no `<svg>`
  // shows it. The ids start high, clear of resources a host or a URL table numbers from 1.
  const ICONS = new Map();
  let nextIcon = 0x40000000;

  function holdIcon(markup) {
    let entry = ICONS.get(markup);
    if (!entry) {
      entry = { id: nextIcon++, count: 0 };
      ICONS.set(markup, entry);
      host.defineIcon(entry.id, markup);
    }
    entry.count++;
    return entry.id;
  }

  function dropIcon(markup) {
    const entry = ICONS.get(markup);
    if (entry && --entry.count === 0) {
      ICONS.delete(markup);
      host.release(entry.id);
    }
  }

  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

  // SVG attribute names that are camel case in SVG itself. Any other name with a capital letter
  // is a React-style spelling of a hyphenated one (`strokeWidth` for `stroke-width`).
  const SVG_CAMEL = new Set([
    "viewBox", "preserveAspectRatio", "gradientUnits", "gradientTransform", "patternUnits",
    "patternContentUnits", "patternTransform", "clipPathUnits", "maskUnits", "maskContentUnits",
    "markerUnits", "markerWidth", "markerHeight", "refX", "refY", "spreadMethod", "stdDeviation",
    "textLength", "lengthAdjust", "startOffset", "pathLength", "baseFrequency", "numOctaves",
    "filterUnits", "primitiveUnits", "kernelMatrix", "kernelUnitLength", "tableValues",
    "surfaceScale", "specularConstant", "specularExponent", "diffuseConstant", "limitingConeAngle",
    "pointsAtX", "pointsAtY", "pointsAtZ", "edgeMode", "targetX", "targetY", "xChannelSelector",
    "yChannelSelector", "attributeName", "attributeType", "calcMode", "keyTimes", "keySplines",
    "keyPoints", "repeatCount", "repeatDur", "systemLanguage", "requiredFeatures", "zoomAndPan",
    "glyphRef", "stitchTiles", "viewTarget", "contentScriptType", "contentStyleType",
  ]);
  const SVG_NAMES = new Map([
    ["className", "class"], ["htmlFor", "for"], ["xlinkHref", "xlink:href"], ["xlinkTitle", "xlink:title"],
    ["xmlSpace", "xml:space"], ["xmlLang", "xml:lang"], ["xmlnsXlink", "xmlns:xlink"],
  ]);

  function svgName(name) {
    name = String(name);
    const named = SVG_NAMES.get(name);
    if (named) return named;
    if (SVG_CAMEL.has(name) || !/[A-Z]/.test(name)) return name;
    return name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
  }

  function escaped(text, attribute) {
    text = String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    return attribute ? text.replace(/"/g, "&quot;") : text;
  }

  // The svg roots whose markup changed, drawn again once, before the host applies the mutations.
  const changedSvgs = new Set();

  function drawSvgs() {
    for (const svg of changedSvgs) svg._draw();
    changedSvgs.clear();
  }

  /** The element of `node` in an `<svg>` subtree: its text, or its element. */
  function svgOwner(node) {
    for (let at = node; at; at = at.parentNode) if (at instanceof Svg) return at;
    return null;
  }

  function svgChanged(node) {
    const svg = svgOwner(node);
    if (!svg || changedSvgs.has(svg)) return;
    if (changedSvgs.size === 0) queueMicrotask(drawSvgs);
    changedSvgs.add(svg);
  }

  // A live svg: after its first drawing, an `<svg>` whose elements change sends each change to
  // the tree as it happens (`svgInsert`, `svgAttribute`, `svgRemove`), and the tree draws its
  // shapes as paths, so a frame of an animation costs what it changes. This needs content the
  // tree's live svg draws; anything else keeps the svg drawn as markup.
  const LIVE_TAGS = new Set([
    "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "defs", "clipPath",
    "linearGradient", "radialGradient", "stop", "title", "desc", "metadata",
  ]);
  const QUIET_TAGS = new Set(["title", "desc", "metadata"]);
  const UNLIVE_ATTRIBUTES = new Set(["mask", "filter", "marker", "marker-start", "marker-mid", "marker-end"]);
  const UNLIVE_STYLE = /(^|;)\s*(mask|filter|marker)[\w-]*\s*:/;

  function liveAttribute(name, text) {
    return !UNLIVE_ATTRIBUTES.has(name) && !(name === "style" && UNLIVE_STYLE.test(text));
  }

  /** Whether any element inside `child` carries class/data attributes that page CSS can target. */
  function hasStyledDescendant(child) {
    if (!(child instanceof SvgElement)) return false;
    for (const [name] of child._attributes()) {
      if (name === "class" || name.startsWith("data-")) return true;
    }
    for (const grandchild of child.childNodes) if (hasStyledDescendant(grandchild)) return true;
    return false;
  }

  /** Whether the tree's live svg can draw `child` and what is in it. */
  function liveable(child, quiet = false) {
    if (!(child instanceof SvgElement)) return quiet;
    if (!LIVE_TAGS.has(child.localName)) return false;
    for (const [name, value] of child._attributes()) if (!liveAttribute(name, value)) return false;
    const inner = quiet || QUIET_TAGS.has(child.localName);
    for (const grandchild of child.childNodes) if (!liveable(grandchild, inner)) return false;
    return true;
  }

  /** The live svg `node` is in, or null. */
  function liveOwner(node) {
    const svg = svgOwner(node);
    return svg?._live ? svg : null;
  }

  function svgStyle(value) {
    if (typeof value !== "object" || value === null) return String(value);
    let css = "";
    for (const name of Object.keys(value)) {
      const part = value[name];
      if (part === null || part === undefined || part === "") continue;
      css += cssName(name) + ":" + (typeof part === "number" && !unitless.includes(cssName(name)) ? part + "px" : part) + ";";
    }
    return css;
  }

  // Elements of any svg by id, for `<use href="#id">` in another svg: icon sprites define
  // symbols in one hidden svg and every icon uses them.
  const SVG_IDS = new Map();

  function nameSvgElement(element, old, id) {
    if (old !== undefined && SVG_IDS.get(old)?.deref() === element) SVG_IDS.delete(old);
    if (id !== undefined) SVG_IDS.set(id, new WeakRef(element));
  }

  const REFERENCE = /href="#([^"]+)"/g;

  // The tree draws each svg as a document of its own, so the elements its `href="#id"`s name
  // in other svgs go into its markup, in a `<defs>`.
  function withReferences(markup) {
    if (!markup.includes('href="#')) return markup;
    const own = new Set();
    for (const found of markup.matchAll(/\sid="([^"]+)"/g)) own.add(found[1]);
    let defs = "";
    let pending = markup;
    while (pending) {
      let next = "";
      for (const found of pending.matchAll(REFERENCE)) {
        const id = found[1];
        if (own.has(id)) continue;
        own.add(id);
        const element = SVG_IDS.get(id)?.deref();
        if (!element || element.getAttribute("id") !== id) continue;
        const added = element._markup();
        defs += added;
        next += added;
      }
      pending = next;
    }
    if (!defs) return markup;
    return markup.slice(0, markup.lastIndexOf("</svg>")) + "<defs>" + defs + "</defs></svg>";
  }

  // The children of an element of an `<svg>`: the markup they write, and how they move.
  const svgChildren = {
    insertBefore(child, before = null) {
      if (before && before.parentNode !== this) throw new Error("the node to insert before is not a child of this node");
      if (before === child) return child;
      for (let at = this; at; at = at.parentNode) if (at === child) throw new Error("a node cannot be inserted into itself or its own subtree");
      const old = child.parentNode;
      const listening = shapeListeners(child);
      if (old) {
        liveOwner(old)?._removed(child);
        svgChanged(old);
        old.childNodes.splice(old.childNodes.indexOf(child), 1);
        if (listening) svgOwner(old)?._listenShapes();
      }
      child.parentNode = this;
      if (before) this.childNodes.splice(this.childNodes.indexOf(before), 0, child);
      else (this.childNodes === NO_CHILDREN ? (this.childNodes = []) : this.childNodes).push(child);
      if (child instanceof Text) child._svgText = true;
      liveOwner(this)?._inserted(child, this, before);
      svgChanged(this);
      if (listening) svgOwner(this)?._listenShapes();
      return child;
    },
    appendChild(child) {
      return this.insertBefore(child, null);
    },
    append(...children) {
      for (const child of children) this.insertBefore(typeof child === "string" ? new SvgText(child) : child, null);
    },
    removeChild(child) {
      if (child.parentNode !== this) throw new Error("the node to remove is not a child of this node");
      liveOwner(this)?._removed(child);
      svgChanged(this);
      this.childNodes.splice(this.childNodes.indexOf(child), 1);
      child.parentNode = null;
      if (shapeListeners(child)) svgOwner(this)?._listenShapes();
      return child;
    },
    get textContent() {
      let text = "";
      for (const child of this.childNodes) text += child.textContent ?? child.data ?? "";
      return text;
    },
    set textContent(value) {
      for (const child of this.childNodes.slice()) this.removeChild(child);
      if (value !== null && value !== undefined && value !== "") this.insertBefore(new SvgText(String(value)), null);
    },
    _markupOf(children) {
      let markup = "";
      for (const child of children) {
        if (child instanceof SvgElement) markup += child._markup();
        else markup += escaped(child.data ?? "", false);
      }
      return markup;
    },
  };

  // `element` and what is inside it as `__ui.svgMeasure` reads them (ui-tree `live_svg.measure`):
  // records split by U+001E, each the parent's record number, the tag, then name/value pairs.
  function svgPacked(element) {
    const records = [];
    const visit = (at, parent) => {
      const number = records.length + 1;
      let record = parent + "\x1f" + at.localName;
      for (const [name, value] of at._attributes()) record += "\x1f" + name + "\x1f" + value;
      records.push(record);
      for (const child of at.childNodes) if (child instanceof SvgElement) visit(child, number);
    };
    visit(element, 0);
    return records.join("\x1e");
  }

  function svgBox(element) {
    const [x, y, width, height] = host.svgMeasure(0, svgPacked(element), 0).split(" ").map(Number);
    const Rect = globalThis.DOMRect;
    return Rect ? new Rect(x, y, width, height) : { x, y, width, height };
  }

  // Whether `element` or an element inside it has listeners.
  function shapeListeners(element) {
    if (!(element instanceof SvgElement)) return false;
    for (const list of element._listeners?.values() ?? []) if (list.length > 0) return true;
    return element.childNodes.some(shapeListeners);
  }

  function quietAncestor(element) {
    for (let at = element; at && at instanceof SvgElement; at = at.parentNode) if (QUIET_TAGS.has(at.localName)) return true;
    return false;
  }

  /** The declarations of `element`'s `style` attribute, read and written as properties. */
  function svgDeclarations(element) {
    const read = () => {
      const map = new Map();
      for (const part of (element.getAttribute("style") ?? "").split(";")) {
        const colon = part.indexOf(":");
        if (colon > 0) map.set(part.slice(0, colon).trim(), part.slice(colon + 1).trim());
      }
      return map;
    };
    const write = (map) => {
      let css = "";
      for (const [name, value] of map) css += name + ": " + value + ";";
      if (css) element.setAttribute("style", css);
      else element.removeAttribute("style");
    };
    const set = (name, value) => {
      const map = read();
      if (value === null || value === undefined || value === "") map.delete(name);
      else map.set(name, String(value));
      write(map);
    };
    const methods = {
      setProperty: (name, value) => set(String(name), value),
      removeProperty: (name) => {
        const old = read().get(String(name)) ?? "";
        set(String(name), null);
        return old;
      },
      getPropertyValue: (name) => read().get(String(name)) ?? "",
      getPropertyPriority: () => "",
      item: (index) => [...read().keys()][index] ?? "",
    };
    return new Proxy(methods, {
      get(target, key) {
        if (typeof key !== "string") return undefined;
        if (key in target) return target[key];
        if (key === "cssText") return element.getAttribute("style") ?? "";
        if (key === "length") return read().size;
        if (/^(?:0|[1-9]\d*)$/.test(key)) return [...read().keys()][Number(key)];
        return read().get(cssName(key)) ?? "";
      },
      set(target, key, value) {
        if (key === "cssText") element.setAttribute("style", String(value));
        else if (typeof key === "string") set(cssName(key), value);
        return true;
      },
    });
  }

  /** Text in an `<svg>`: its `<text>` and `<title>` contents. */
  class SvgText {
    #data;

    constructor(data = "") {
      this.#data = String(data);
      this.parentNode = null;
      this.childNodes = NO_CHILDREN;
    }

    get data() {
      return this.#data;
    }

    set data(value) {
      value = String(value);
      if (value === this.#data) return;
      this.#data = value;
      const live = liveOwner(this);
      if (live && !QUIET_TAGS.has(this.parentNode?.localName)) live._leave();
      svgChanged(this);
    }

    get textContent() {
      return this.#data;
    }

    set textContent(value) {
      this.data = value;
    }

    get nextSibling() {
      const siblings = this.parentNode?.childNodes;
      return siblings ? siblings[siblings.indexOf(this) + 1] ?? null : null;
    }

    get previousSibling() {
      const siblings = this.parentNode?.childNodes;
      return siblings ? siblings[siblings.indexOf(this) - 1] ?? null : null;
    }

    contains(other) {
      for (let node = other; node; node = node.parentNode) if (node === this) return true;
      return false;
    }

    remove() {
      this.parentNode?.removeChild(this);
    }

    destroy() {
      this.remove();
    }

    cloneNode() {
      return new SvgText(this.#data);
    }
  }

  /**
   * An element inside an `<svg>`: `path`, `circle`, `g`, `linearGradient` and the rest. It is
   * no node of the tree: it is markup its `Svg` root draws. Its attributes take SVG's names or
   * React's spellings (`strokeWidth`, `xlinkHref`).
   */
  class SvgElement {
    #attributes = new Map();

    constructor(tag) {
      this.localName = String(tag);
      this._svg = true;
      this.tagName = this.localName;
      this.namespaceURI = SVG_NAMESPACE;
      this.parentNode = null;
      this.childNodes = [];
    }

    getAttribute(name) {
      return this.#attributes.get(svgName(name)) ?? null;
    }

    hasAttribute(name) {
      return this.#attributes.has(svgName(name));
    }

    getAttributeNames() {
      return [...this.#attributes.keys()];
    }

    get dataset() {
      return (this._dataset ??= datasetOf(this));
    }

    setAttribute(name, value) {
      name = svgName(name);
      if (value === null || value === undefined || value === false) {
        this.removeAttribute(name);
        return;
      }
      const text = name === "style" ? svgStyle(value) : String(value);
      if (this.#attributes.get(name) === text) return;
      if (name === "id") nameSvgElement(this, this.#attributes.get(name), text);
      this.#attributes.set(name, text);
      this._written(name, text);
    }

    removeAttribute(name) {
      name = svgName(name);
      if (name === "id" && this.#attributes.has(name)) nameSvgElement(this, this.#attributes.get(name), undefined);
      if (this.#attributes.delete(name)) this._written(name, null);
    }

    setAttributeNS(namespace, name, value) {
      this.setAttribute(name, value);
    }

    getAttributeNS(namespace, name) {
      return this.getAttribute(name);
    }

    removeAttributeNS(namespace, name) {
      this.removeAttribute(name);
    }

    /** The element's `style` attribute as a declaration object: `style.display = "none"`. */
    get style() {
      return this._style ??= svgDeclarations(this);
    }

    _attributes() {
      return this.#attributes;
    }

    _written(name, text) {
      const live = liveOwner(this);
      if (!live) svgChanged(this);
      else if (text !== null && !liveAttribute(name, text)) live._leave();
      else host.svgAttribute(live.nodeId, this._n, name, text);
    }

    get firstChild() {
      return this.childNodes[0] ?? null;
    }

    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }

    get nextSibling() {
      const siblings = this.parentNode?.childNodes;
      return siblings ? siblings[siblings.indexOf(this) + 1] ?? null : null;
    }

    get previousSibling() {
      const siblings = this.parentNode?.childNodes;
      return siblings ? siblings[siblings.indexOf(this) - 1] ?? null : null;
    }

    contains(other) {
      for (let node = other; node; node = node.parentNode) if (node === this) return true;
      return false;
    }

    remove() {
      this.parentNode?.removeChild(this);
    }

    cloneNode(deep = false) {
      const copy = new SvgElement(this.localName);
      for (const [name, value] of this.#attributes) copy.setAttribute(name, value);
      if (deep) for (const child of this.childNodes) copy.appendChild(child.cloneNode(true));
      return copy;
    }

    /** Takes the element out of its `<svg>`. It is plain markup, so nothing else is freed. */
    destroy() {
      this.remove();
    }

    /**
     * Hears pointer events on this element's shapes, as on the web: its `<svg>` turns live (see
     * `Svg`) and the tree tells which shape is under the pointer.
     */
    addEventListener(type, listener, options) {
      if (listener == null) return;
      const capture = options === true || !!options?.capture;
      this._listeners ??= new Map();
      let list = this._listeners.get(type);
      if (!list) this._listeners.set(type, (list = []));
      if (list.some((entry) => entry.listener === listener && entry.capture === capture)) return;
      list.push({ listener, capture, once: !!options?.once, passive: !!options?.passive });
      svgOwner(this)?._listenShapes();
    }

    removeEventListener(type, listener, options) {
      const list = this._listeners?.get(type);
      if (!list) return;
      const capture = options === true || !!options?.capture;
      const index = list.findIndex((entry) => entry.listener === listener && entry.capture === capture);
      if (index < 0) return;
      list.splice(index, 1);
      svgOwner(this)?._listenShapes();
    }

    dispatchEvent(event) {
      if (typeof event?.type !== "string") throw new TypeError("dispatchEvent takes an Event");
      return propagate(event instanceof CoreEvent ? event : adopt(event,this));
    }

    /** The box of its geometry in its own user space: a shape's fill, a group's children. */
    getBBox() {
      return svgBox(this);
    }

    /** The length of a shape's outline in user units. */
    getTotalLength() {
      return Number(host.svgMeasure(1, svgPacked(this), 0));
    }

    /** The point `distance` along a shape's outline, clamped to its ends. */
    getPointAtLength(distance) {
      const [x, y] = host.svgMeasure(2, svgPacked(this), Number(distance) || 0).split(" ").map(Number);
      return { x, y };
    }

    _run(event, capture) {
      const list = this._listeners?.get(event.type);
      if (!list) return;
      for (const entry of list.slice()) {
        if (event._immediate) return;
        if (entry.capture !== capture) continue;
        if (entry.once) this.removeEventListener(event.type, entry.listener, entry.capture);
        if (entry.passive) event._inPassive = (event._inPassive || 0) + 1;
        try {
          if (typeof entry.listener === "function") entry.listener.call(this, event);
          else entry.listener.handleEvent(event);
        } catch (error) {
          reportError(error);
        } finally {
          if (entry.passive) event._inPassive--;
        }
      }
    }

    _markup() {
      let markup = "<" + this.localName;
      for (const [name, value] of this.#attributes) markup += " " + name + '="' + escaped(value, true) + '"';
      if (this.childNodes.length === 0) return markup + "/>";
      return markup + ">" + svgChildren._markupOf(this.childNodes) + "</" + this.localName + ">";
    }
  }

  for (const name of ["insertBefore", "appendChild", "append", "removeChild"]) SvgElement.prototype[name] = svgChildren[name];
  Object.defineProperty(SvgElement.prototype, "textContent", Object.getOwnPropertyDescriptor(svgChildren, "textContent"));

  // Attributes of an `<svg>` root the tree has: they go to its node. Every other one is markup.
  function treeAttribute(name) {
    return name === "class" || name === "className" || name === "id" || name === "role" || name === "tabIndex"
      || name === "tabindex" || name === "testId" || name === "label" || name === "cursor" || name === "transition"
      || name === "inert" || name === "disabled" || name === "element" || name === "lang" || name === "dir"
      || name.startsWith("data-") || ariaName(name) !== null;
  }

  /**
   * An inline `<svg>`, as the web has it: its children are `SvgElement`s and `SvgText`s, and
   * the tree draws the markup they make as an icon. Its look, class, events and accessibility
   * are the node's; `viewBox`, `fill`, `width` and the other SVG attributes are markup.
   * Changes are drawn once, before the host applies the batch.
   */
  class Svg extends Node {
    #attributes = new Map();
    #markup = "";
    // Live: element numbers in use, and freed ones to use again.
    _live = false;
    _count = 0;
    _free = [];

    constructor() {
      // The tree's node for drawn SVG markup is an icon; to code it is an `svg`.
      super(4,"svg");
      this._svg=true;
      this.namespaceURI = SVG_NAMESPACE;
      // Page selectors such as `button svg` and preflight's `svg { display: block }` name it.
      host.attribute(this.nodeId, "element", "svg");
      svgChanged(this);
    }

    cloneNode(deep=false) {
      const copy=this._shallowClone();
      for (const name of Object.keys(this._attrs)) copy.setAttribute(name,this._attrs[name]);
      if (deep) for (const child of this.childNodes) copy.appendChild(child.cloneNode(true));
      return copy;
    }

    destroy() {
      this._forget();
      changedSvgs.delete(this);
      super.destroy();
    }

    _shallowClone() {
      const copy = new Svg();
      for (const [name, value] of this.#attributes) copy.setAttribute(name, value);
      return copy;
    }

    getAttribute(name) {
      return treeAttribute(String(name)) ? super.getAttribute(name) : this.#attributes.get(svgName(name)) ?? null;
    }

    setAttribute(name, value) {
      name = String(name);
      if (treeAttribute(name)) {
        super.setAttribute(name === "tabindex" ? "tabIndex" : name, value);
        return;
      }
      name = svgName(name);
      if (name === "xmlns") return;
      if (value === null || value === undefined || value === false || value === "") {
        this.removeAttribute(name);
        return;
      }
      const text = name === "style" ? svgStyle(value) : String(value);
      if (this.#attributes.get(name) === text) return;
      this.#attributes.set(name, text);
      this._written(name, text);
    }

    removeAttribute(name) {
      name = String(name);
      if (treeAttribute(name)) super.removeAttribute(name);
      else if (this.#attributes.delete(svgName(name))) this._written(svgName(name), null);
    }

    setAttributeNS(namespace, name, value) {
      this.setAttribute(name, value);
    }

    getAttributeNS(namespace, name) {
      return this.getAttribute(name);
    }

    /** The box of what it draws, in its user space (inside `viewBox`). */
    getBBox() {
      return svgBox(this);
    }

    _attributes() {
      return this.#attributes;
    }

    _written(name, text) {
      if (!this._live) svgChanged(this);
      else if (text !== null && !liveAttribute(name, text)) this._leave();
      else host.svgAttribute(this.nodeId, 0, name, text);
    }

    /** Sends the elements to the tree as a live svg, once its markup was drawn and changed. */
    _goLive() {
      this._forget();
      this._live = true;
      for (const [name, value] of this.#attributes) host.svgAttribute(this.nodeId, 0, name, value);
      for (const child of this.childNodes) this._inserted(child, this, null);
    }

    /** Back to markup: content the live svg does not draw came in. */
    _leave() {
      if (!this._live) return;
      this._live = false;
      this._count = 0;
      this._free = [];
      host.svgRemove(this.nodeId, 0);
      svgChanged(this);
    }

    _inserted(child, parent, before) {
      if (!(child instanceof SvgElement)) {
        if (!QUIET_TAGS.has(parent.localName) && !(parent !== this && svgOwner(parent) && quietAncestor(parent))) this._leave();
        return;
      }
      if (!liveable(child, quietAncestor(parent))) {
        this._leave();
        return;
      }
      this._send(child, parent === this ? 0 : parent._n, before instanceof SvgElement ? before._n : -1);
    }

    _send(element, parent, before) {
      element._n = this._free.pop() ?? ++this._count;
      host.svgInsert(this.nodeId, element._n, element.localName, parent, before);
      for (const [name, value] of element._attributes()) host.svgAttribute(this.nodeId, element._n, name, value);
      for (const child of element.childNodes) if (child instanceof SvgElement) this._send(child, element._n, -1);
    }

    _removed(child) {
      if (!(child instanceof SvgElement) || !child._n) return;
      host.svgRemove(this.nodeId, child._n);
      const free = (element) => {
        if (element._n) this._free.push(element._n);
        element._n = 0;
        for (const grandchild of element.childNodes) if (grandchild instanceof SvgElement) free(grandchild);
      };
      free(child);
    }

    /** The markup the tree draws, as `outerHTML` gives it. */
    get outerHTML() {
      let markup = '<svg xmlns="' + SVG_NAMESPACE + '"';
      const children = svgChildren._markupOf(this.childNodes);
      let xlink = this.#attributes.has("xmlns:xlink");
      for (const [name, value] of this.#attributes) {
        markup += " " + name + '="' + escaped(value, true) + '"';
      }
      if (!xlink && children.includes("xlink:")) markup += ' xmlns:xlink="http://www.w3.org/1999/xlink"';
      return markup + ">" + children + "</svg>";
    }

    _draw() {
      if (!nodes[this.nodeId] || this._live) return;
      const canGoLive = this.childNodes.length > 0 && this.childNodes.every((child) => liveable(child));
      if (canGoLive && (this._extra || !this.#attributes.has("viewBox") || this.childNodes.some(hasStyledDescendant))) {
        this._goLive();
        return;
      }
      const markup = withReferences(this.outerHTML);
      if (markup === this.#markup) return;
      if (this.#markup && this.childNodes.every((child) => liveable(child))) {
        this._goLive();
        return;
      }
      this._forget();
      this.#markup = markup;
      host.source(this.nodeId, holdIcon(markup));
    }

    _forget() {
      if (this.#markup) dropIcon(this.#markup);
      this.#markup = "";
    }

    /**
     * Listens for what the listeners on its elements need. Elements are told apart only once
     * the svg is live, so listeners make it go live.
     */
    _listenShapes() {
      let types = new Set();
      const visit = (element) => {
        for (const [type, list] of element._listeners ?? []) if (list.length > 0) types.add(type);
        for (const child of element.childNodes) if (child instanceof SvgElement) visit(child);
      };
      for (const child of this.childNodes) if (child instanceof SvgElement) visit(child);
      let extra = 0;
      for (const type of types) {
        const kind = kinds.indexOf(pointerOf[type] ?? type);
        if (kind < 0) continue;
        extra = (extra | (1 << listenerBit(kind))) >>> 0;
        if (HOVER_TYPES.has(type)) extra |= HOVER_FLAGS;
      }
      if (extra === (this._extra ?? 0)) return;
      this._extra = extra;
      syncMask(this);
      if (extra && !this._live) svgChanged(this);
    }

    /** The element numbered `n`, or null. */
    _numbered(n) {
      if (!n) return null;
      const find = (element) => {
        if (element._n === n) return element;
        for (const child of element.childNodes) {
          if (child instanceof SvgElement) {
            const found = find(child);
            if (found) return found;
          }
        }
        return null;
      };
      for (const child of this.childNodes) {
        if (child instanceof SvgElement) {
          const found = find(child);
          if (found) return found;
        }
      }
      return null;
    }

    /**
     * Sends a pointer record that came to the svg to the element under the pointer, with the
     * over, out, enter and leave events the web sends as the pointer moves between elements.
     */
    _pointer(event) {
      const type = event.type;
      const leaving = type === "pointerout" || type === "pointerleave" || type === "pointercancel";
      const shape = leaving ? null : this._numbered(event._element);
      const old = this._hovered && this._hovered.parentNode && svgOwner(this._hovered) === this ? this._hovered : null;
      let replaced = false;
      if (shape !== old && type !== "pointerenter" && type !== "pointerleave") {
        this._hovered = shape;
        if (old) {
          dispatchEvent(pointerCopy("pointerout", old, event));
          for (let at = old; at instanceof SvgElement && !at.contains(shape); at = at.parentNode) {
            dispatchEvent(pointerCopy("pointerleave", at, event));
          }
          if (type === "pointerout") replaced = true;
        }
        if (shape) {
          dispatchEvent(pointerCopy("pointerover", shape, event));
          if (type === "pointerover") {
            replaced = true;
            this._entering = true;
          } else {
            enterChain(shape, old, event);
          }
        }
      }
      if (replaced) return false;
      if (type === "pointerenter") {
        dispatchEvent(event);
        if (this._entering && this._hovered) enterChain(this._hovered, null, event);
        this._entering = false;
        return event.defaultPrevented;
      }
      if (shape && type !== "pointerleave") event.target = shape;
      dispatchEvent(event);
      return event.defaultPrevented;
    }
  }

  // Element listeners for these need the svg's moves, enters and leaves to tell hovering apart.
  const HOVER_TYPES = new Set(["pointerover", "pointerout", "pointerenter", "pointerleave"]);
  const HOVER_FLAGS = (1 << 3) | (1 << 4) | (1 << 5) | (1 << 28) | (1 << 29);

  // A pointer event like `base` of type `type` at `target`.
  function pointerCopy(type, target, base) {
    const event = new CoreEvent(type,target);
    for (const key of Object.keys(base)) {
      if (!(key in event) || key === "clientX" || key === "clientY" || key === "x" || key === "y") event[key] = base[key];
    }
    event.type = type;
    event.target = target;
    event.bubbles = !noBubble.includes(type);
    event.cancelable = cancelableEvents.includes(type);
    return event;
  }

  // pointerenter at `shape` and its element ancestors not containing `from`, outermost first.
  function enterChain(shape, from, base) {
    const chain = [];
    for (let at = shape; at instanceof SvgElement && !(from && at.contains(from)); at = at.parentNode) chain.push(at);
    for (let i = chain.length - 1; i >= 0; i--) dispatchEvent(pointerCopy("pointerenter", chain[i], base));
  }

  for (const name of ["insertBefore", "appendChild", "append", "removeChild"]) Svg.prototype[name] = svgChildren[name];
  Object.defineProperty(Svg.prototype, "textContent", Object.getOwnPropertyDescriptor(svgChildren, "textContent"));

  return {Svg,SvgElement,SvgText,flush:drawSvgs};
}
class TreeSvgElement extends Node {
  constructor(tag) {
    super(0,tag);
    this._svg=true;
    this.namespaceURI="http://www.w3.org/2000/svg";
  }
  setAttributeNS(ns,name,value) { this.setAttribute(name,value); }
  getAttributeNS(ns,name) { return this.getAttribute(name); }
  removeAttributeNS(ns,name) { this.removeAttribute(name); }
}
class TreeSvg extends TreeSvgElement {
  constructor() { super("svg"); }
  get kind() { return "svg"; }
}
const shapes = !host.nodeObjects && host.svgInsert ? wireSvg() : null;
export const Svg = shapes?.Svg ?? TreeSvg;
export const SvgText = shapes?.SvgText ?? Text;
export const SvgElement = shapes?.SvgElement ?? TreeSvgElement;
export function createSvgElement(tag) {
  return tag==="svg" ? new Svg() : new SvgElement(tag);
}
export function flushSvg() {
  if (shapes) shapes.flush();
  else host.flush?.();
}
export function createImage(src, style) { const image = new Image(src); image.style.set(style); return image; }
// The live regions `announce` speaks through, one per politeness, made on first use.
const regions = Object.create(null);
// A box screen readers read and nothing shows, as the web's visually hidden pattern.
const VISUALLY_HIDDEN = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
  pointerEvents: "none",
};

/**
 * Has screen readers say `message` without showing it, as a toast or a "Saved" would. Polite
 * messages wait for the reader to finish; `{ politeness: "assertive" }` interrupts it. The
 * same message twice is said twice. Nothing happens before `mount`.
 */
export function announce(message, { politeness = "polite" } = {}) {
  if (!rootNode) return;
  const key = politeness === "assertive" ? "assertive" : "polite";
  let region = regions[key];
  if (!region || region.parentNode !== rootNode) {
    region = regions[key] = createBox(VISUALLY_HIDDEN);
    region.setAttribute("aria-live", key);
    region.setAttribute("aria-atomic", "true");
    rootNode.appendChild(region);
  }
  // A region announces changes, not what it holds when it appears, so the text waits a
  // moment; each message is a node of its own so a repeat is a change too.
  setTimeout(() => {
    if (region.parentNode !== rootNode) return;
    for (const child of region.childNodes.slice()) child.destroy();
    const text = createText(String(message));
    region.appendChild(text);
    setTimeout(() => {
      if (text.parentNode === region) text.destroy();
    }, ANNOUNCEMENT_LIFETIME);
  }, ANNOUNCEMENT_DELAY);
}

const ANNOUNCEMENT_DELAY = 100;
const ANNOUNCEMENT_LIFETIME = 7000;

// The option bits of `__ui.markdown`.
const MARKDOWN_FLAGS = { tables: 1, strikethrough: 2, taskLists: 4, autolinkLiterals: 8, footnotes: 16, frontmatter: 32, alerts: 64 };
const GFM = 1 | 2 | 4 | 8;

/**
 * The syntax tree of Markdown `text`, in the shape of mdast (what remark gives): plain
 * objects with `type` and `children`. CommonMark, with GitHub's tables, strikethrough,
 * task lists and autolinks unless `gfm` is false. `footnotes`, `frontmatter` and
 * `alerts` (`> [!NOTE]`, a node of type `alert` with a `kind`) turn those on.
 */
export function parseMarkdown(text, options = {}) {
  let flags = options.gfm === false ? 0 : GFM;
  for (const name in MARKDOWN_FLAGS) {
    if (options[name] === true) flags |= MARKDOWN_FLAGS[name];
    else if (options[name] === false) flags &= ~MARKDOWN_FLAGS[name];
  }
  return JSON.parse(host.markdown ? host.markdown(String(text), flags) : native(212, String(text), flags));
}

export function mount(node) {
  unmount();
  host.root(node._id);
  rootNode = node;
  if (hasControls) updateControls(node);
  if (scopedSheets) syncSheets();
  if (styleElements.length) stylesChanged();
  return node;
}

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
function refresh() { if (rootNode && host.restyle) host.restyle(rootNode._id); }
if (!host.compileStyleSheet && !host.styleSheet) host.compileStyleSheet = text => {
  const bytes = native(119, String(text), false);
  if (bytes === undefined) throw new Error("Runtime stylesheet compilation is disabled");
  return bytes;
};

// The native JS bridge reads the active list from _sheets. In a host with a
// separate sheet protocol each adoption has its own durable handle, including
// repeated adoptions of the same sheet and sheets with no rules yet.
const frameSheets = [];
/**
 * Defines `@keyframes name` as CSS would: `{ from: { opacity: 0 }, "50%": {...}, to: {...} }`,
 * with selectors such as `"0%, 100%"` too. Style objects name it in `animation` or
 * `animationName`. Defining a name again replaces its rule; `null` removes it.
 */
export function defineKeyframes(name, frames) {
  const entries = [];
  for (const selector of Object.keys(frames ?? {})) {
    let css = "";
    const declarations = frames[selector];
    for (const property of Object.keys(declarations)) {
      const value = declarations[property];
      if (value === null || value === undefined || value === "") continue;
      css += cssName(property) + ":" + cssValue(cssName(property), value) + ";";
    }
    for (const part of selector.split(",")) {
      const text = part.trim().toLowerCase();
      const offset = text === "from" ? 0 : text === "to" ? 1 : parseFloat(text) / 100;
      if (!(offset >= 0 && offset <= 1)) throw new Error(`@silkui/core: bad keyframe selector '${part}'`);
      entries.push({offset, css});
    }
  }
  name = String(name);
  if (host.keyframes) {
    // Validate every selector before appending anything to the host queue.
    for (const entry of entries) host.keyframe(entry.offset, entry.css);
    host.keyframes(name);
    return;
  }
  const index = frameSheets.findIndex(entry => entry.name === name);
  if (!entries.length) {
    if (index < 0) return;
    frameSheets.splice(index,1);
  } else {
    let css = "@keyframes " + cssEscape(name) + "{";
    for (const entry of entries) css += entry.offset * 100 + "%{" + entry.css + "}";
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css + "}");
    if (index < 0) frameSheets.push({name,sheet});
    else frameSheets[index].sheet = sheet;
  }
  scopedSheets = true;
  syncSheets();
}

const importedSheets = [];
const styleElements = [];
let appliedStyles = [], installedSheets = [], stylesPending = false, nextSheet = 1;
function clearInstalled() {
  for (const entry of installedSheets) if (entry.live) host.styleSheet(3,entry.id,"");
  installedSheets.length = 0;
}
function syncSheets() {
  if (!rootNode) return;
  const sheets = [];
  for (const entry of importedSheets) sheets.push(entry.sheet);
  for (const style of appliedStyles) if (style.sheet) sheets.push(style.sheet);
  if (rootNode._adopted) sheets.push(...rootNode._adopted);
  for (const entry of frameSheets) sheets.push(entry.sheet);
  rootNode._sheets = sheets;
  if (host.styleSheet && !host.storeStyleSheet) {
    clearInstalled();
    for (const sheet of sheets) {
      if (nextSheet >= 0x80000000) throw new RangeError("Too many stylesheet adoptions");
      const entry = {sheet,id:nextSheet++,live:!sheet.disabled && sheet._compiled !== undefined};
      installedSheets.push(entry);
      if (entry.live) host.styleSheet(1,entry.id,sheet._compiled);
    }
  }
  refresh();
}
function assignAdopted(node, next) {
  for (const sheet of next) if (!(sheet instanceof CSSStyleSheet)) throw new TypeError("Expected a constructed CSSStyleSheet");
  scopedSheets = true;
  if (!node._adopted) node._adopted = [];
  node._adopted.splice(0,node._adopted.length,...next);
  if (node === rootNode) syncSheets();
  else {
    node._sheets = node._adopted;
    if (node.isConnected) refresh();
  }
}
function adoptedList(node) {
  if (node._sheetView) return node._sheetView;
  const values = node._adopted ??= [];
  const numeric = key => typeof key === "string" && /^(0|[1-9][0-9]*)$/.test(key);
  function put(key, value) {
    const next = values.slice();
    next[key] = value;
    assignAdopted(node,next);
    return true;
  }
  const proxy = new Proxy(values,{
    get(target,key) {
      if (!["copyWithin","fill","pop","push","reverse","shift","sort","splice","unshift"].includes(key)) return target[key];
      // Validate the final array once before exposing any of the mutations.
      return (...args) => {
        const next = values.slice();
        const result = next[key](...args);
        assignAdopted(node,next);
        return result === next ? proxy : result;
      };
    },
    set(target,key,value) {
      if (key === "length" || numeric(key)) return put(key,value);
      target[key] = value;
      return true;
    },
    defineProperty(target,key,descriptor) {
      if (key !== "length" && !numeric(key)) return Reflect.defineProperty(target,key,descriptor);
      if (!("value" in descriptor) || descriptor.get || descriptor.set || descriptor.configurable === false || descriptor.writable === false)
        throw new TypeError("Stylesheet entries must remain mutable");
      return put(key,descriptor.value);
    },
    deleteProperty(target,key) {
      if (numeric(key)) return Number(key) >= values.length;
      return delete target[key];
    }
  });
  node._sheetView = proxy;
  return proxy;
}
function encodedSheet(bytes) {
  if (typeof bytes === "string") return bytes;
  if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
  if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected compiled stylesheet bytes");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let encoded = "";
  for (let i=0; i<bytes.length; i+=3) {
    const bits = (bytes[i]<<16) | ((bytes[i+1]??0)<<8) | (bytes[i+2]??0);
    encoded += alphabet[bits>>>18] + alphabet[(bits>>>12)&63]
      + (i+1<bytes.length ? alphabet[(bits>>>6)&63] : "=")
      + (i+2<bytes.length ? alphabet[bits&63] : "=");
  }
  return encoded;
}
function replacementError() { return formError("NotAllowedError","A stylesheet replacement is already pending"); }
function replaceSheet(sheet, text, compiled) {
  if (compiled !== undefined) {
    if (host.storeStyleSheet) host.storeStyleSheet(sheet,compiled);
    else if (host.styleSheet) host.styleSheet(0,0,compiled);
  }
  sheet._compiled = compiled;
  sheet._text = text;
  if (!sheet.disabled) for (const entry of installedSheets) {
    if (entry.sheet !== sheet) continue;
    if (compiled !== undefined) host.styleSheet(entry.live ? 2 : 1,entry.id,compiled);
    else if (entry.live) host.styleSheet(3,entry.id,"");
    entry.live = compiled !== undefined;
  }
  if (scopedSheets) refresh();
}
function compileSheet(sheet,text) {
  const compiled = host.styleSheet ? host.compileStyleSheet?.(text) : native(119,text,false);
  const css = compiled === undefined ? native(108,text) : text;
  replaceSheet(sheet,css,compiled);
}
export class CSSStyleSheet {
  constructor() { this._text = ""; this._disabled = false; }
  static fromCompiled(bytes) {
    const sheet = new CSSStyleSheet();
    sheet.replaceCompiled(bytes);
    return sheet;
  }
  get disabled() { return this._disabled; }
  set disabled(value) {
    if (!!value === this._disabled) return;
    this._disabled = !!value;
    if (host.styleSheet && !host.storeStyleSheet) syncSheets();
    else refresh();
  }
  replaceSync(text) {
    if (this._replacing) throw replacementError();
    compileSheet(this,String(text));
  }
  replaceCompiled(bytes) {
    if (this._replacing) throw replacementError();
    const compiled = host.styleSheet ? encodedSheet(bytes) : native(119,bytes,true);
    replaceSheet(this,"",compiled);
  }
  replace(text) {
    if (this._replacing) return Promise.reject(replacementError());
    const source = String(text);
    this._replacing = true;
    return Promise.resolve().then(() => {
      try { compileSheet(this,source); return this; }
      finally { this._replacing = false; }
    });
  }
  insertRule(rule,index=0) {
    if (this._replacing) throw replacementError();
    compileSheet(this,native(109,this._text,index,rule));
    return index;
  }
  deleteRule(index) {
    if (this._replacing) throw replacementError();
    compileSheet(this,native(110,this._text,index));
  }
  get cssRules() {
    return native(111, this._text).map(rule => ({
      selectorText: rule.selectorText, cssText: rule.selectorText + " {" + rule.body + "}",
    }));
  }
}
export function updateStyleSheet(id,compiled) {
  const key = String(id);
  const at = importedSheets.findIndex(entry => entry.key === key);
  if (compiled === null) {
    if (at < 0) return;
    importedSheets.splice(at,1);
  } else if (at < 0) {
    importedSheets.push({key,sheet:CSSStyleSheet.fromCompiled(compiled)});
    scopedSheets = true;
  } else {
    importedSheets[at].sheet.replaceCompiled(compiled);
    return;
  }
  syncSheets();
}
function stylesChanged() {
  if (stylesPending || !rootNode || !styleElements.length) return;
  stylesPending = true;
  queueMicrotask(() => {
    stylesPending = false;
    const live = styleElements.filter(element => element.isConnected);
    live.sort(treeOrder);
    let reorder = live.length !== appliedStyles.length;
    for (let i=0;i<live.length;i++) {
      if (live[i]._compile() || live[i] !== appliedStyles[i]) reorder = true;
    }
    appliedStyles = live;
    if (reorder) syncSheets();
  });
}
export class StyleElement extends Node {
  constructor() {
    super(0,"style");
    styleElements.push(this);
    this._styleSheet = null;
    this.style.set({display:"none"});
  }
  get sheet() { return this.isConnected ? this._styleSheet : null; }
  _compile() {
    let source = "";
    for (const child of this.childNodes) if (child.nodeType === 3) source += child.data;
    if (source === this._source) return false;
    const first = !this._styleSheet;
    const sheet = this._styleSheet ?? new CSSStyleSheet();
    try { sheet.replaceSync(source); }
    catch (error) {
      console.warn("Stylesheet did not compile",error.message);
      return false;
    }
    this._source = source;
    this._styleSheet = sheet;
    scopedSheets = true;
    return first;
  }
  destroy() {
    const index = styleElements.indexOf(this);
    if (index >= 0) {
      stylesChanged();
      styleElements.splice(index,1);
    }
    super.destroy();
  }
}
function unmount() {
  if (!rootNode) return;
  clearInstalled();
  rootNode._sheets = rootNode._adopted ?? [];
  regions.polite = regions.assertive = null;
  rootNode = null;
  appliedStyles = [];
}
host.unload = () => {
  terminateComputePool();
  unmount();
  for (const node of nodes.slice()) if (node && nodes[node._id]) node.destroy();
  pointers.clear();
  touches.clear();
  frameSheets.length = 0;
  importedSheets.length = 0;
  styleElements.length = 0;
};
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
// The browser and Node adapters expose rectangles directly. In the Silk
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

// Attach live ranges to their endpoint nodes, so operations in unrelated
// trees don't have to walk every range ever created. A subtree flag lets
// removal skip branches with no endpoints. Weak references are pruned on
// visits and the last registration is cleared as soon as a boundary moves.
function markRangeAncestors(node) {
  while (node && !node._rangeBranch) {
    node._rangeBranch=true;
    node=node.parentNode;
  }
}
function trackRange(node, ref) {
  (node._rangeRefs ??= []).push(ref);
  markRangeAncestors(node);
}
function untrackRange(node, ref) {
  if (!node?._rangeRefs) return;
  const list=node._rangeRefs;
  const i=list.indexOf(ref);
  if (i>=0) list.splice(i,1);
  if (!list.length) node._rangeRefs=null;
}
function collectRanges(list,node) {
  const refs=node._rangeRefs;
  if (!refs) return;
  let kept=0;
  for (const ref of refs) {
    const range=ref.deref();
    if (!range) continue;
    refs[kept++]=ref;
    if (!list.includes(range)) list.push(range);
  }
  refs.length=kept;
  if (!kept) node._rangeRefs=null;
}
function visitRanges(node,other,update) {
  const ranges=[];
  collectRanges(ranges,node);
  if (other) collectRanges(ranges,other);
  for (const range of ranges) update(range);
}
function removingRanges(child,parent) {
  const ranges=[];
  collectRanges(ranges,parent);
  if (child._rangeBranch) {
    const stack=[child];
    while (stack.length) {
      const current=stack.pop();
      collectRanges(ranges,current);
      for (const node of current.childNodes) if (node._rangeBranch) stack.push(node);
    }
  }
  if (!ranges.length) return;
  const index=indexIn(child);
  for (const range of ranges) range._removing(child,parent,index);
}

function nodeLength(node) {
  return node.nodeType === 3 ? node.length : node.childNodes.length;
}

function indexIn(node) {
  return node.parentNode ? node.parentNode.childNodes.indexOf(node) : 0;
}

function rootOf(node) {
  while (node.parentNode) node = node.parentNode;
  return node;
}

function isInclusiveAncestor(ancestor, node) {
  for (; node; node = node.parentNode) if (node === ancestor) return true;
  return false;
}

// -1 when `a` comes before `b` in tree order, 1 after, 0 the same node. One root.
function treeOrder(a, b) {
  if (a === b) return 0;
  const up = [];
  for (let node = a; node; node = node.parentNode) up.push(node);
  const other = [];
  for (let node = b; node; node = node.parentNode) other.push(node);
  let i = up.length - 1;
  let j = other.length - 1;
  while (i >= 0 && j >= 0 && up[i] === other[j]) {
    i--;
    j--;
  }
  if (i < 0) return -1;
  if (j < 0) return 1;
  const siblings = up[i + 1].childNodes;
  return siblings.indexOf(up[i]) < siblings.indexOf(other[j]) ? -1 : 1;
}

// The position of boundary point (a, aOffset) relative to (b, bOffset): -1 before, 0 equal,
// 1 after. Both are in one tree.
function comparePoints(a, aOffset, b, bOffset) {
  if (a === b) return aOffset === bOffset ? 0 : aOffset < bOffset ? -1 : 1;
  if (treeOrder(a, b) > 0) return -comparePoints(b, bOffset, a, aOffset);
  if (isInclusiveAncestor(a, b)) {
    let child = b;
    while (child.parentNode !== a) child = child.parentNode;
    if (indexIn(child) < aOffset) return 1;
  }
  return -1;
}

// The next node in tree order inside `within`, or null.
function following(node, within, skipChildren = false) {
  if (!skipChildren && node.childNodes.length) return node.childNodes[0];
  for (; node && node !== within; node = node.parentNode) {
    const next = node.nextSibling;
    if (next) return next;
  }
  return null;
}

function checkNode(node, what) {
  if (!(node instanceof Node)) throw new TypeError(what + " is not a node");
  return node;
}

/** The fields every range has: two boundary points. */
export class AbstractRange {
  constructor() {
    if (new.target === AbstractRange) throw new TypeError("Illegal constructor");
  }

  get startContainer() {
    return this._startNode;
  }

  get startOffset() {
    return this._startOffset;
  }

  get endContainer() {
    return this._endNode;
  }

  get endOffset() {
    return this._endOffset;
  }

  get collapsed() {
    return this._startNode === this._endNode && this._startOffset === this._endOffset;
  }
}

/** A range that does not follow changes to the tree, and is not checked when made. */
export class StaticRange extends AbstractRange {
  constructor(init) {
    super();
    if (init == null || typeof init !== "object") throw new TypeError("StaticRange needs its four members");
    for (const key of ["startContainer", "startOffset", "endContainer", "endOffset"]) {
      if (init[key] === undefined) throw new TypeError("StaticRange needs " + key);
    }
    this._startNode = checkNode(init.startContainer, "startContainer");
    this._startOffset = init.startOffset >>> 0;
    this._endNode = checkNode(init.endContainer, "endContainer");
    this._endOffset = init.endOffset >>> 0;
  }
}

// The node a new range starts in: the mounted root, else a detached one of its own.
let rangeHome = null;
const geometryOnly = {};

/** A live range: it follows insertions, removals and text changes, as on the web. */
export class Range extends AbstractRange {
  static START_TO_START = 0;
  static START_TO_END = 1;
  static END_TO_END = 2;
  static END_TO_START = 3;

  constructor(mode) {
    super();
    const home = rootNode ?? (rangeHome ??= createBox());
    this._startNode = this._endNode = home;
    this._startOffset = this._endOffset = 0;
    if (mode===geometryOnly) return;
    this._live = typeof WeakRef==="function" ? new WeakRef(this) : { deref:()=>this };
    this._changed();
  }

  get commonAncestorContainer() {
    let container = this._startNode;
    while (!isInclusiveAncestor(container, this._endNode)) container = container.parentNode;
    return container;
  }

  _changed() {
    if (!this._live) return;
    const a=this._startNode, b=this._endNode;
    if (this._watchedA!==a || this._watchedB!==b) {
      untrackRange(this._watchedA,this._live);
      if (this._watchedB!==this._watchedA) untrackRange(this._watchedB,this._live);
      trackRange(a,this._live);
      if (b!==a) trackRange(b,this._live);
      this._watchedA=a;
      this._watchedB=b;
    }
    if (this._onChange) this._onChange();
  }

  #set(node, offset, start) {
    checkNode(node, "the container");
    offset = offset >>> 0;
    if (offset > nodeLength(node)) throw formError("IndexSizeError", "the offset is past the end of the node");
    if (start) {
      if (rootOf(node) !== rootOf(this._startNode) || comparePoints(node, offset, this._endNode, this._endOffset) > 0) {
        this._endNode = node;
        this._endOffset = offset;
      }
      this._startNode = node;
      this._startOffset = offset;
    } else {
      if (rootOf(node) !== rootOf(this._startNode) || comparePoints(node, offset, this._startNode, this._startOffset) < 0) {
        this._startNode = node;
        this._startOffset = offset;
      }
      this._endNode = node;
      this._endOffset = offset;
    }
    this._changed();
  }

  setStart(node, offset) {
    this.#set(node, offset, true);
  }

  setEnd(node, offset) {
    this.#set(node, offset, false);
  }

  _pieces() {
    const start=this._startNode, end=this._endNode;
    if (start===end && start.nodeType===3)
      return [{node:start,first:this._startOffset,last:this._endOffset}];
    const pieces=[];
    const within=this.commonAncestorContainer;
    for (let node=following(within,within); node; node=following(node,within)) {
      if (node.nodeType!==3) continue;
      if (node===start) pieces.push({node,first:this._startOffset,last:node.length});
      else if (node===end) pieces.push({node,first:0,last:this._endOffset});
      else if (this.#contains(node)) pieces.push({node,first:0,last:node.length});
    }
    return pieces;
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

  setStartBefore(node) {
    this.#set(parentOf(node), indexIn(node), true);
  }

  setStartAfter(node) {
    this.#set(parentOf(node), indexIn(node) + 1, true);
  }

  setEndBefore(node) {
    this.#set(parentOf(node), indexIn(node), false);
  }

  setEndAfter(node) {
    this.#set(parentOf(node), indexIn(node) + 1, false);
  }

  collapse(toStart = false) {
    if (toStart) {
      this._endNode = this._startNode;
      this._endOffset = this._startOffset;
    } else {
      this._startNode = this._endNode;
      this._startOffset = this._endOffset;
    }
    this._changed();
  }

  selectNode(node) {
    const parent = parentOf(node);
    const index = indexIn(node);
    this.#select(parent, index, parent, index + 1);
  }

  selectNodeContents(node) {
    checkNode(node, "the node");
    this.#select(node, 0, node, nodeLength(node));
  }

  #select(startNode, startOffset, endNode, endOffset) {
    this._startNode = startNode;
    this._startOffset = startOffset;
    this._endNode = endNode;
    this._endOffset = endOffset;
    this._changed();
  }

  compareBoundaryPoints(how, sourceRange) {
    how = Number(how) & 0xffff;
    if (how > 3) throw formError("NotSupportedError", "compareBoundaryPoints takes 0 to 3");
    if (!(sourceRange instanceof Range)) throw new TypeError("compareBoundaryPoints takes a Range");
    if (rootOf(this._startNode) !== rootOf(sourceRange._startNode)) throw formError("WrongDocumentError", "the ranges are in different trees");
    const thisStart = how === 0 || how === 3;
    const otherStart = how === 0 || how === 1;
    return comparePoints(
      thisStart ? this._startNode : this._endNode,
      thisStart ? this._startOffset : this._endOffset,
      otherStart ? sourceRange._startNode : sourceRange._endNode,
      otherStart ? sourceRange._startOffset : sourceRange._endOffset,
    );
  }

  #checkPoint(node, offset) {
    if (offset > nodeLength(node)) throw formError("IndexSizeError", "the offset is past the end of the node");
  }

  comparePoint(node, offset) {
    checkNode(node, "the node");
    offset = offset >>> 0;
    if (rootOf(node) !== rootOf(this._startNode)) throw formError("WrongDocumentError", "the node is in a different tree");
    this.#checkPoint(node, offset);
    if (comparePoints(node, offset, this._startNode, this._startOffset) < 0) return -1;
    if (comparePoints(node, offset, this._endNode, this._endOffset) > 0) return 1;
    return 0;
  }

  isPointInRange(node, offset) {
    checkNode(node, "the node");
    offset = offset >>> 0;
    if (rootOf(node) !== rootOf(this._startNode)) return false;
    this.#checkPoint(node, offset);
    return comparePoints(node, offset, this._startNode, this._startOffset) >= 0
      && comparePoints(node, offset, this._endNode, this._endOffset) <= 0;
  }

  intersectsNode(node) {
    checkNode(node, "the node");
    if (rootOf(node) !== rootOf(this._startNode)) return false;
    const parent = node.parentNode;
    if (!parent) return true;
    const offset = indexIn(node);
    return comparePoints(parent, offset, this._endNode, this._endOffset) < 0
      && comparePoints(parent, offset + 1, this._startNode, this._startOffset) > 0;
  }

  cloneRange() {
    const copy = new Range();
    copy.#select(this._startNode, this._startOffset, this._endNode, this._endOffset);
    return copy;
  }

  detach() {}

  #contains(node) {
    return rootOf(node) === rootOf(this._startNode)
      && comparePoints(node, 0, this._startNode, this._startOffset) > 0
      && comparePoints(node, nodeLength(node), this._endNode, this._endOffset) < 0;
  }

  #partlyContains(node) {
    return isInclusiveAncestor(node, this._startNode) !== isInclusiveAncestor(node, this._endNode);
  }

  toString() {
    const start = this._startNode;
    const end = this._endNode;
    if (start === end && start.nodeType === 3) return start.data.slice(this._startOffset, this._endOffset);
    let text = start.nodeType === 3 ? start.data.slice(this._startOffset) : "";
    const within = this.commonAncestorContainer;
    for (let node = following(within, within); node; node = following(node, within)) {
      if (node.nodeType === 3 && this.#contains(node)) text += node.data;
    }
    if (end.nodeType === 3) text += end.data.slice(0, this._endOffset);
    return text;
  }

  // The parts of the contents algorithms the three of them share.
  #split() {
    const startNode = this._startNode;
    const endNode = this._endNode;
    const common = this.commonAncestorContainer;
    const children = common.childNodes;
    const first = isInclusiveAncestor(startNode, endNode) ? null : children.find((child) => this.#partlyContains(child)) ?? null;
    let last = null;
    if (!isInclusiveAncestor(endNode, startNode)) {
      for (let i = children.length - 1; i >= 0; i--) {
        if (this.#partlyContains(children[i])) {
          last = children[i];
          break;
        }
      }
    }
    return { common, first, last, contained: children.filter((child) => this.#contains(child)) };
  }

  // Where the range collapses after its contents leave.
  #after() {
    if (isInclusiveAncestor(this._startNode, this._endNode)) return [this._startNode, this._startOffset];
    let reference = this._startNode;
    while (reference.parentNode && !isInclusiveAncestor(reference.parentNode, this._endNode)) reference = reference.parentNode;
    return [reference.parentNode, indexIn(reference) + 1];
  }

  deleteContents() {
    if (this.collapsed) return;
    const startNode = this._startNode;
    const startOffset = this._startOffset;
    const endNode = this._endNode;
    const endOffset = this._endOffset;
    if (startNode === endNode && startNode.nodeType === 3) {
      startNode.replaceData(startOffset, endOffset - startOffset, "");
      return;
    }
    const remove = [];
    const within = this.commonAncestorContainer;
    for (let node = following(within, within); node; ) {
      if (this.#contains(node)) {
        remove.push(node);
        node = following(node, within, true);
      } else {
        node = following(node, within);
      }
    }
    const [node, offset] = this.#after();
    if (startNode.nodeType === 3) startNode.replaceData(startOffset, startNode.length - startOffset, "");
    for (const child of remove) child.remove();
    if (endNode.nodeType === 3) endNode.replaceData(0, endOffset, "");
    this.#select(node, offset, node, offset);
  }

  #contents(extract) {
    const fragment = new DocumentFragment();
    if (this.collapsed) return fragment;
    const startNode = this._startNode;
    const startOffset = this._startOffset;
    const endNode = this._endNode;
    const endOffset = this._endOffset;
    if (startNode === endNode && startNode.nodeType === 3) {
      const clone = startNode.cloneNode();
      clone.data = startNode.substringData(startOffset, endOffset - startOffset);
      fragment.appendChild(clone);
      if (extract) startNode.replaceData(startOffset, endOffset - startOffset, "");
      return fragment;
    }
    const { first, last, contained } = this.#split();
    const after = extract ? this.#after() : null;
    if (first?.nodeType === 3) {
      const clone = startNode.cloneNode();
      clone.data = startNode.substringData(startOffset, startNode.length - startOffset);
      fragment.appendChild(clone);
      if (extract) startNode.replaceData(startOffset, startNode.length - startOffset, "");
    } else if (first) {
      const clone = first.cloneNode();
      fragment.appendChild(clone);
      const inner = new Range();
      inner.#select(startNode, startOffset, first, nodeLength(first));
      clone.appendChild(inner.#contents(extract));
    }
    for (const child of contained) fragment.appendChild(extract ? child : child.cloneNode(true));
    if (last?.nodeType === 3) {
      const clone = endNode.cloneNode();
      clone.data = endNode.substringData(0, endOffset);
      fragment.appendChild(clone);
      if (extract) endNode.replaceData(0, endOffset, "");
    } else if (last) {
      const clone = last.cloneNode();
      fragment.appendChild(clone);
      const inner = new Range();
      inner.#select(last, 0, endNode, endOffset);
      clone.appendChild(inner.#contents(extract));
    }
    if (extract) this.#select(after[0], after[1], after[0], after[1]);
    return fragment;
  }

  /** Moves the contents into a new fragment and collapses the range where they were. */
  extractContents() {
    return this.#contents(true);
  }

  /** Copies the contents into a new fragment. */
  cloneContents() {
    return this.#contents(false);
  }

  /** The nodes `html` parses to, in a new fragment, as the DOM Parsing spec's createContextualFragment. */
  createContextualFragment(html) {
    const fragment = new DocumentFragment();
    parseHTML(String(html), fragment);
    return fragment;
  }

  /** Inserts `node` at the start of the range. */
  insertNode(node) {
    checkNode(node, "the node");
    const start = this._startNode;
    if ((start.nodeType === 3 && !start.parentNode) || start === node) {
      throw formError("HierarchyRequestError", "cannot insert the node there");
    }
    let reference = start.nodeType === 3 ? start : start.childNodes[this._startOffset] ?? null;
    const parent = reference ? reference.parentNode : start;
    if (isInclusiveAncestor(node, parent)) throw formError("HierarchyRequestError", "a node cannot be inserted into itself");
    if (parent.nodeType === 3) throw formError("HierarchyRequestError", "text has no children");
    if (start.nodeType === 3) reference = start.splitText(this._startOffset);
    if (node === reference) reference = node.nextSibling;
    if (node.parentNode) node.remove();
    let offset = reference ? indexIn(reference) : nodeLength(parent);
    offset += node.nodeType === 11 ? node.childNodes.length : 1;
    parent.insertBefore(node, reference);
    if (this.collapsed) this.#set(parent, offset, false);
  }

  /** Wraps the contents in `newParent`. */
  surroundContents(newParent) {
    checkNode(newParent, "the new parent");
    const within = this.commonAncestorContainer;
    for (let node = within; node; node = following(node, within)) {
      if (node.nodeType !== 3 && this.#partlyContains(node)) {
        throw formError("InvalidStateError", "the range splits an element");
      }
    }
    if (newParent.nodeType === 11) throw formError("InvalidNodeTypeError", "a fragment cannot surround the range");
    const fragment = this.extractContents();
    while (newParent.firstChild) newParent.removeChild(newParent.firstChild);
    this.insertNode(newParent);
    newParent.appendChild(fragment);
    this.selectNode(newParent);
  }

  // The DOM Standard's live range steps, run by the nodes as they change.

  _inserted(parent, index) {
    const a = this._startNode, b = this._startOffset, c = this._endNode, d = this._endOffset;
    if (this._startNode === parent && this._startOffset > index) this._startOffset++;
    if (this._endNode === parent && this._endOffset > index) this._endOffset++;
    if (a !== this._startNode || b !== this._startOffset || c !== this._endNode || d !== this._endOffset) this._changed();
  }

  _removing(child, parent, index) {
    const a = this._startNode, b = this._startOffset, c = this._endNode, d = this._endOffset;
    if (isInclusiveAncestor(child, this._startNode)) {
      this._startNode = parent;
      this._startOffset = index;
    }
    if (isInclusiveAncestor(child, this._endNode)) {
      this._endNode = parent;
      this._endOffset = index;
    }
    if (this._startNode === parent && this._startOffset > index) this._startOffset--;
    if (this._endNode === parent && this._endOffset > index) this._endOffset--;
    if (a !== this._startNode || b !== this._startOffset || c !== this._endNode || d !== this._endOffset) this._changed();
  }

  _replaced(node, offset, count, added) {
    const a = this._startNode, b = this._startOffset, c = this._endNode, d = this._endOffset;
    if (this._startNode === node) {
      if (this._startOffset > offset + count) this._startOffset += added - count;
      else if (this._startOffset > offset) this._startOffset = offset;
    }
    if (this._endNode === node) {
      if (this._endOffset > offset + count) this._endOffset += added - count;
      else if (this._endOffset > offset) this._endOffset = offset;
    }
    if (a !== this._startNode || b !== this._startOffset || c !== this._endNode || d !== this._endOffset) this._changed();
  }

  _split(node, rest, offset, parent, index) {
    const a = this._startNode, b = this._startOffset, c = this._endNode, d = this._endOffset;
    if (this._startNode === node && this._startOffset > offset) {
      this._startNode = rest;
      this._startOffset -= offset;
    }
    if (this._endNode === node && this._endOffset > offset) {
      this._endNode = rest;
      this._endOffset -= offset;
    }
    if (this._startNode === parent && this._startOffset === index + 1) this._startOffset++;
    if (this._endNode === parent && this._endOffset === index + 1) this._endOffset++;
    if (a !== this._startNode || b !== this._startOffset || c !== this._endNode || d !== this._endOffset) this._changed();
  }

  _joined(current, node, length, index) {
    const a = this._startNode, b = this._startOffset, c = this._endNode, d = this._endOffset;
    if (this._startNode === current) {
      this._startNode = node;
      this._startOffset += length;
    }
    if (this._endNode === current) {
      this._endNode = node;
      this._endOffset += length;
    }
    if (this._startNode === current.parentNode && this._startOffset === index) {
      this._startNode = node;
      this._startOffset = length;
    }
    if (this._endNode === current.parentNode && this._endOffset === index) {
      this._endNode = node;
      this._endOffset = length;
    }
    if (a !== this._startNode || b !== this._startOffset || c !== this._endNode || d !== this._endOffset) this._changed();
  }
}

for (const [name, value] of [["START_TO_START", 0], ["START_TO_END", 1], ["END_TO_END", 2], ["END_TO_START", 3]]) {
  Object.defineProperty(Range.prototype, name, { value, enumerable: true });
}

function parentOf(node) {
  checkNode(node, "the node");
  if (!node.parentNode) throw formError("InvalidNodeTypeError", "the node has no parent");
  return node.parentNode;
}

/** A new live range, collapsed at the start of the root. */
export function createRange() {
  return new Range();
}

function rangeAt(startNode,startOffset,endNode,endOffset,mode) {
  const range = new Range(mode);
  range.setStart(startNode,startOffset);
  range.setEnd(endNode,endOffset);
  return range;
}
export function rangeClientRects(startNode,startOffset,endNode,endOffset) {
  return rangeAt(startNode,startOffset,endNode,endOffset,geometryOnly).getClientRects();
}
export function rangeBoundingClientRect(startNode,startOffset,endNode,endOffset) {
  return rangeAt(startNode,startOffset,endNode,endOffset,geometryOnly).getBoundingClientRect();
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

// A point the tree has in a `<br>` (its text node), as a point in the br's parent.
function fromTreePoint(node, offset) {
  if (!(node instanceof LineBreak) || !node.parentNode) return [node, offset];
  return [node.parentNode, indexIn(node) + (offset > 0 ? 1 : 0)];
}

// Caret steps, for the target ranges of deletes and for Selection.modify. A block here is an
// element whose display is not inline.
function isBlock(node) {
  if (node.nodeType !== 1 || node instanceof LineBreak) return false;
  const display = typeof node.nodeId === "number" ? String(raw(node,"display") ?? "") : "";
  if (display) return !/^(inline|inline-block|inline-table|none|contents)$/.test(display);
  return ["div","p","pre","li","section","article","blockquote","ul","ol"].includes(node.localName);
}

// The block `node` is in, inside `host` (the host itself when there is none).
function blockIn(host, node) {
  for (let at = node; at && at !== host; at = at.parentNode) if (isBlock(at)) return at;
  return host;
}

// What the caret steps over whole: an element that is not editable (`contenteditable="false"`
// inside the host), a `<br>`, or a replaced element (an image, a control, a canvas).
const REPLACED = ["img", "svg", "video", "audio", "canvas", "iframe", "object", "embed", "input", "select", "textarea", "button", "meter", "progress"];

function isAtom(node) {
  if (node.nodeType !== 1) return false;
  return node instanceof LineBreak || node.contentEditable === "false" || node._kind !== 0 || REPLACED.includes(node.localName);
}

function isLeaf(node) {
  return node.nodeType === 3 ? node.length > 0 : isAtom(node);
}

// The next node in tree order inside `within`, stepping over what is inside an atom.
function nextOutsideAtoms(node, within) {
  return following(node, within, isAtom(node));
}

// The node before `node` in tree order (its previous sibling's last descendant outside atoms,
// or its parent), inside `within`.
function preceding(node, within) {
  if (node === within) return null;
  let at = node.previousSibling;
  if (!at) return node.parentNode === within ? null : node.parentNode;
  while (at.lastChild && !isAtom(at)) at = at.lastChild;
  return at;
}

// The leaf before (or after) the point (`container`, `offset`) in tree order, inside `host`.
function leafBeside(host, container, offset, forward) {
  let at;
  if (forward) {
    at = container.nodeType === 3 ? following(container, host, true) : container.childNodes[offset] ?? following(container, host, true);
    for (; at; at = nextOutsideAtoms(at, host)) if (isLeaf(at)) return at;
    return null;
  }
  at = container.nodeType === 3 ? null : container.childNodes[offset - 1];
  if (at) while (at.lastChild && !isAtom(at)) at = at.lastChild;
  else at = preceding(container, host);
  for (; at; at = preceding(at, host)) if (isLeaf(at)) return at;
  return null;
}

let segmenter;

// The UTF-16 offset of the grapheme boundary before (or after) `offset` in `text`.
function graphemeStep(text, offset, forward) {
  if (segmenter===undefined) segmenter=typeof Intl!=="undefined" && Intl.Segmenter ? new Intl.Segmenter() : null;
  if (segmenter) {
    let last = 0;
    for (const { index } of segmenter.segment(text)) {
      if (forward && index > offset) return index;
      if (!forward && index >= offset) return last;
      last = index;
    }
    return forward ? text.length : last;
  }
  const code = forward ? text.charCodeAt(offset) : text.charCodeAt(offset - 1);
  const pair = forward ? code >= 0xd800 && code < 0xdc00 : code >= 0xdc00 && code < 0xe000;
  return forward ? Math.min(text.length, offset + (pair ? 2 : 1)) : Math.max(0, offset - (pair ? 2 : 1));
}

function wordStep(text, offset, forward) {
  if (forward) {
    const rest = /^\s*\S*/.exec(text.slice(offset))[0];
    return offset + Math.max(rest.length, 1);
  }
  const before = /\S*\s*$/.exec(text.slice(0, offset))[0];
  return offset - Math.max(before.length, 1);
}

// The first point in text (or the start) inside `node`.
function startIn(node) {
  for (let at = node; at; at = nextOutsideAtoms(at, node)) {
    if (at.nodeType === 3) return [at, 0];
    if (at !== node && isAtom(at)) return [at.parentNode, indexIn(at)];
  }
  return [node, 0];
}

// The last point in text (or the end) inside `node`; before a `<br>` that ends it.
function endIn(node) {
  let at = node;
  while (at.lastChild && (at === node || !isAtom(at))) at = at.lastChild;
  if (at === node) return [node, node.childNodes.length];
  if (at.nodeType === 3) return [at, at.length];
  return [at.parentNode, indexIn(at) + (at instanceof LineBreak ? 0 : 1)];
}

// The point one `unit` ("character", "word", "line" to the line's edge, "paragraph" to the
// block's edge) before or after (`node`, `offset`), inside `host`. A step out of a block
// crosses only the boundary; a step onto an atom takes it whole.
function stepFrom(host, node, offset, forward, unit) {
  if (unit === "line") {
    const found = nativeLineStep(node, offset, forward, true);
    if (found && host.contains(found[0])) return found;
    unit = "paragraph";
  }
  const block = blockIn(host, node);
  if (unit === "paragraph") {
    const [edgeNode, edgeOffset] = forward ? endIn(block) : startIn(block);
    if (comparePoints(edgeNode, edgeOffset, node, offset) !== 0) return [edgeNode, edgeOffset];
  } else if (node.nodeType === 3 && (forward ? offset < node.length : offset > 0)) {
    const to = unit === "word" ? wordStep(node.data, offset, forward) : graphemeStep(node.data, offset, forward);
    return [node, Math.max(0, Math.min(node.length, to))];
  }
  const leaf = leafBeside(host, node, offset, forward);
  if (!leaf) return [node, offset];
  if (blockIn(host, leaf) !== block) return leaf.nodeType === 3 ? [leaf, forward ? 0 : leaf.length] : [leaf.parentNode, indexIn(leaf) + (forward ? 0 : 1)];
  if (leaf.nodeType === 3) {
    const edge = forward ? 0 : leaf.length;
    if (unit === "paragraph") return [leaf, edge];
    return stepFrom(host, leaf, edge, forward, unit);
  }
  return [leaf.parentNode, indexIn(leaf) + (forward ? 1 : 0)];
}

// A line step the tree lays out: to the line's edge (`boundary`), else to the next line. Null
// where the tree cannot tell (no layout, or a host without one).
function nativeLineStep(node, offset, forward, boundary) {
  if (!host.lineStep || typeof node.nodeId !== "number") return null;
  if (!host.lineStep(node.nodeId, offset, forward ? 1 : 0, boundary ? 1 : 0)) return null;
  const found = nodes[host.geometry(0)];
  return found ? fromTreePoint(found, host.geometry(1)) : null;
}

function modifySelection(selection, alter, direction, granularity) {
  alter = String(alter).toLowerCase();
  direction = String(direction).toLowerCase();
  granularity = String(granularity).toLowerCase();
  if (alter !== "move" && alter !== "extend") return;
  if (!["forward", "backward", "left", "right"].includes(direction)) return;
  if (!selection.rangeCount) return;
  const forward = direction === "forward" || direction === "right";
  const anchor = [selection.anchorNode, selection.anchorOffset];
  let focus = [selection.focusNode, selection.focusOffset];
  const host = editingHostOf(focus[0]) ?? rootOf(focus[0]);
  if (alter === "move" && !selection.isCollapsed) {
    const range = selection.getRangeAt(0);
    focus = forward ? [range.endContainer, range.endOffset] : [range.startContainer, range.startOffset];
    if (granularity === "character") return selection.collapse(focus[0], focus[1]);
  }
  let next;
  switch (granularity) {
    case "character":
    case "word":
      next = stepFrom(host, focus[0], focus[1], forward, granularity);
      break;
    case "line":
      next = nativeLineStep(focus[0], focus[1], forward, false) ?? blockStep(host, focus, forward);
      break;
    case "lineboundary":
      next = nativeLineStep(focus[0], focus[1], forward, true) ?? stepFrom(host, focus[0], focus[1], forward, "paragraph");
      break;
    case "sentence":
    case "sentenceboundary":
    case "paragraphboundary":
      next = stepFrom(host, focus[0], focus[1], forward, "paragraph");
      break;
    case "paragraph":
      next = blockStep(host, focus, forward);
      break;
    case "documentboundary":
      next = forward ? endIn(host) : startIn(host);
      break;
    default:
      return;
  }
  if (!host.contains(next[0])) return;
  if (alter === "move") selection.collapse(next[0], next[1]);
  else selection.setBaseAndExtent(anchor[0], anchor[1], next[0], next[1]);
}

// The same place in the next (or previous) block: its edge, as a line step falls back to.
function blockStep(host, [node, offset], forward) {
  const edge = stepFrom(host, node, offset, forward, "paragraph");
  const out = stepFrom(host, edge[0], edge[1], forward, "character");
  return comparePoints(out[0], out[1], edge[0], edge[1]) === 0 ? edge : stepFrom(host, out[0], out[1], forward, "paragraph");
}

// The document's selection. The tree keeps it (presses, drags, keys, select all) and paints
// it; the one `Selection` reads it from there and tells the tree what scripts change. Its
// ranges are live Ranges in tree order, one per stretch: a selection across children that
// layout reorders (flex order, placed grid cells, positioned boxes) has one per piece seen.
const SELECTION = {};

function checkOffset(node, offset) {
  offset = offset >>> 0;
  if (offset > nodeLength(node)) throw formError("IndexSizeError", "the offset is past the end of the node");
  return offset;
}

function inDocument(node) {
  return rootNode !== null && rootOf(node) === rootNode;
}

/** The document's selection, as `getSelection()` answers it. */
export class Selection {
  #anchor = null;
  #anchorOffset = 0;
  #focus = null;
  #focusOffset = 0;
  #ranges = [];
  #backward = false;
  // Changed by a script and not yet told to the tree.
  #pending = false;

  constructor(token) {
    if (token !== SELECTION) throw new TypeError("Illegal constructor");
  }

  // Reads what the tree has, after telling it what a script changed.
  #sync() {
    if (this.#pending) this.#flush();
    if (!host.selection) {
      if (this.#anchor && !inDocument(this.#anchor)) this.#forget();
      return;
    }
    const count = host.selection();
    const rawAnchor = count ? nodes[host.geometry(0)] : null;
    const rawFocus = count ? nodes[host.geometry(2)] : null;
    if (!rawAnchor || !rawFocus) {
      if (this.#anchor) this.#forget();
      return;
    }
    const [anchor, anchorOffset] = fromTreePoint(rawAnchor, host.geometry(1));
    const [focus, focusOffset] = fromTreePoint(rawFocus, host.geometry(3));
    const stretches = [];
    for (let i = 0; i < count; i++) {
      const at = 4 + 4 * i;
      const start = nodes[host.geometry(at)];
      const end = nodes[host.geometry(at + 2)];
      if (start && end) stretches.push([...fromTreePoint(start, host.geometry(at + 1)), ...fromTreePoint(end, host.geometry(at + 3))]);
    }
    const same = anchor === this.#anchor && anchorOffset === this.#anchorOffset && focus === this.#focus
      && focusOffset === this.#focusOffset && stretches.length === this.#ranges.length
      && stretches.every(([a, b, c, d], i) => {
        const range = this.#ranges[i];
        return range._startNode === a && range._startOffset === b && range._endNode === c && range._endOffset === d;
      });
    if (same) return;
    this.#unhook();
    this.#anchor = anchor;
    this.#anchorOffset = anchorOffset;
    this.#focus = focus;
    this.#focusOffset = focusOffset;
    this.#backward = comparePoints(anchor, this.#anchorOffset, focus, this.#focusOffset) > 0;
    this.#ranges = stretches.map(([a, b, c, d]) => {
      const range = new Range();
      range._startNode = a;
      range._startOffset = b;
      range._endNode = c;
      range._endOffset = d;
      return this.#hook(range);
    });
  }

  #flush() {
    this.#pending = false;
    if (!this.#anchor) host.setSelection?.(0, 0, 0, 0);
    else host.setSelection?.(this.#anchor.nodeId, this.#anchorOffset, this.#focus.nodeId, this.#focusOffset);
  }

  #schedule() {
    if (!host.setSelection) {
      if (host.documentInput && !publishingSelection) {
        const a=treePoint(this.#anchor,this.#anchorOffset);
        const b=treePoint(this.#focus,this.#focusOffset);
        host.documentInput(a[0],a[1],b[0],b[1]);
      }
      if (rootNode) send(rootNode,"selectionchange",0,0,{bubbles:false,cancelable:false});
      return;
    }
    if (this.#pending) return;
    this.#pending = true;
    queueMicrotask(() => {
      if (this.#pending) this.#flush();
    });
  }

  #hook(range) {
    range._changed();
    range._onChange = () => this.#moved(range);
    return range;
  }

  #unhook() {
    for (const range of this.#ranges) range._onChange=null;
  }

  #forget() {
    this.#unhook();
    this.#anchor = this.#focus = null;
    this.#anchorOffset = this.#focusOffset = 0;
    this.#ranges = [];
    this.#backward = false;
  }

  // A script or a mutation moved one of the ranges: the selection becomes that range.
  #moved(range) {
    const backward = this.#backward;
    this.#unhook();
    this.#ranges = [this.#hook(range)];
    this.#anchor = backward ? range._endNode : range._startNode;
    this.#anchorOffset = backward ? range._endOffset : range._startOffset;
    this.#focus = backward ? range._startNode : range._endNode;
    this.#focusOffset = backward ? range._startOffset : range._endOffset;
    this.#schedule();
  }

  #set(anchor, anchorOffset, focus, focusOffset) {
    const range = new Range();
    const forward = comparePoints(anchor, anchorOffset, focus, focusOffset) <= 0;
    range._startNode = forward ? anchor : focus;
    range._startOffset = forward ? anchorOffset : focusOffset;
    range._endNode = forward ? focus : anchor;
    range._endOffset = forward ? focusOffset : anchorOffset;
    this.#unhook();
    this.#ranges = [this.#hook(range)];
    this.#anchor = anchor;
    this.#anchorOffset = anchorOffset;
    this.#focus = focus;
    this.#focusOffset = focusOffset;
    this.#backward = !forward;
    this.#schedule();
  }

  get anchorNode() { this.#sync(); return this.#anchor; }
  get anchorOffset() { this.#sync(); return this.#anchorOffset; }
  get focusNode() { this.#sync(); return this.#focus; }
  get focusOffset() { this.#sync(); return this.#focusOffset; }

  get isCollapsed() {
    this.#sync();
    return this.#anchor === this.#focus && this.#anchorOffset === this.#focusOffset;
  }

  get rangeCount() { this.#sync(); return this.#ranges.length; }

  /** "None", "Caret" (collapsed) or "Range". */
  get type() {
    this.#sync();
    return !this.#anchor ? "None" : this.isCollapsed ? "Caret" : "Range";
  }

  /** "forward" when the focus comes after the anchor, "backward" before it, "none" when collapsed. */
  get direction() {
    this.#sync();
    if (!this.#anchor || this.isCollapsed) return "none";
    return this.#backward ? "backward" : "forward";
  }

  getRangeAt(index) {
    this.#sync();
    index = index >>> 0;
    if (index >= this.#ranges.length) throw formError("IndexSizeError", "the selection has no range " + index);
    return this.#ranges[index];
  }

  /** Selects `range`, which then is the selection's own: changing it changes the selection. Does nothing while something is selected. */
  addRange(range) {
    if (!(range instanceof Range)) throw new TypeError("addRange takes a Range");
    this.#sync();
    if (this.#ranges.length || !inDocument(range._startNode)) return;
    this.#unhook();
    this.#ranges = [this.#hook(range)];
    this.#anchor = range._startNode;
    this.#anchorOffset = range._startOffset;
    this.#focus = range._endNode;
    this.#focusOffset = range._endOffset;
    this.#backward = false;
    this.#schedule();
  }

  removeRange(range) {
    this.#sync();
    if (!this.#ranges.includes(range)) throw formError("NotFoundError", "the range is not in the selection");
    this.removeAllRanges();
  }

  removeAllRanges() {
    if (!this.#anchor && !this.#pending && !this.#ranges.length) {
      this.#sync();
      if (!this.#anchor) return;
    }
    this.#forget();
    this.#schedule();
  }

  empty() { this.removeAllRanges(); }

  /** Puts a caret at (`node`, `offset`); `null` removes the selection. */
  collapse(node, offset = 0) {
    if (node === null) return this.removeAllRanges();
    checkNode(node, "the node");
    offset = checkOffset(node, offset);
    if (inDocument(node)) this.#set(node, offset, node, offset);
  }

  setPosition(node, offset = 0) { return this.collapse(node, offset); }

  collapseToStart() {
    this.#sync();
    if (!this.#ranges.length) throw formError("InvalidStateError", "nothing is selected");
    const first = this.#ranges[0];
    this.#set(first._startNode, first._startOffset, first._startNode, first._startOffset);
  }

  collapseToEnd() {
    this.#sync();
    if (!this.#ranges.length) throw formError("InvalidStateError", "nothing is selected");
    const last = this.#ranges[this.#ranges.length - 1];
    this.#set(last._endNode, last._endOffset, last._endNode, last._endOffset);
  }

  /** Moves the focus to (`node`, `offset`); the anchor stays. */
  extend(node, offset = 0) {
    checkNode(node, "the node");
    this.#sync();
    if (!this.#anchor) throw formError("InvalidStateError", "nothing is selected");
    offset = checkOffset(node, offset);
    if (inDocument(node)) this.#set(this.#anchor, this.#anchorOffset, node, offset);
  }

  setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset) {
    checkNode(anchorNode, "the anchor node");
    checkNode(focusNode, "the focus node");
    anchorOffset = checkOffset(anchorNode, anchorOffset);
    focusOffset = checkOffset(focusNode, focusOffset);
    if (inDocument(anchorNode) && inDocument(focusNode)) this.#set(anchorNode, anchorOffset, focusNode, focusOffset);
  }

  selectAllChildren(node) {
    checkNode(node, "the node");
    if (inDocument(node)) this.#set(node, 0, node, node.childNodes.length);
  }

  deleteFromDocument() {
    this.#sync();
    for (const range of [...this.#ranges]) range.deleteContents();
  }

  /** Whether the selection holds all of `node`, or any of it with `allowPartialContainment`. */
  containsNode(node, allowPartialContainment = false) {
    checkNode(node, "the node");
    this.#sync();
    if (!this.#ranges.length || !inDocument(node)) return false;
    const parent = node.parentNode;
    const startNode = parent ?? node;
    const start = parent ? indexIn(node) : 0;
    const endNode = parent ?? node;
    const end = parent ? start + 1 : nodeLength(node);
    return this.#ranges.some((range) => allowPartialContainment
      ? comparePoints(startNode, start, range._endNode, range._endOffset) < 0 && comparePoints(endNode, end, range._startNode, range._startOffset) > 0
      : comparePoints(range._startNode, range._startOffset, startNode, start) <= 0 && comparePoints(endNode, end, range._endNode, range._endOffset) <= 0);
  }

  getComposedRanges() {
    this.#sync();
    return this.#ranges.map((range) => new StaticRange({
      startContainer: range._startNode, startOffset: range._startOffset, endContainer: range._endNode, endOffset: range._endOffset,
    }));
  }

  /**
   * Moves (`alter` "move") or extends ("extend") the selection one `granularity` ("character",
   * "word", "line", "lineboundary", "paragraph", "paragraphboundary", "sentence",
   * "sentenceboundary", "documentboundary") "forward", "backward", "left" or "right".
   */
  modify(alter, direction, granularity) {
    modifySelection(this, alter, direction, granularity);
  }

  // Anchor node, offset, focus node, offset, or null: what a script set without asking the tree again.
  _ends() {
    if (!this.#pending) this.#sync();
    return this.#anchor ? [this.#anchor, this.#anchorOffset, this.#focus, this.#focusOffset] : null;
  }

  /** The selected text as copying gives it: rendered white space, line breaks between blocks. */
  toString() {
    this.#sync();
    if (!this.#ranges.length) return "";
    if (host.selectionText) return host.selectionText();
    let value="", parent=null;
    for (const range of this.#ranges) {
      for (const piece of range._pieces()) {
        if (parent && piece.node.parentNode!==parent) value+="\n";
        value+=piece.node.data.slice(piece.first,piece.last);
        parent=piece.node.parentNode;
      }
    }
    return value;
  }
}

const selection = new Selection(SELECTION);
export function getSelection() {
  if (host.documentInput) host.documentActive=true;
  return selection;
}
globalThis.getSelection = getSelection;
// Desktop document selection uses UTF-16 offsets at the VM boundary.
function treePoint(node,offset) {
  if (!node) return [0,0];
  if (node.nodeType===3) return [node.nodeId,offset];
  const after=node.childNodes[offset];
  if (after) {
    const leaf=textLeaves(after)[0];
    if (leaf) return [leaf.nodeId,0];
  }
  const before=offset>0 && node.childNodes[offset-1];
  if (before) {
    const leaves=textLeaves(before);
    const leaf=leaves[leaves.length-1];
    if (leaf) return [leaf.nodeId,leaf.length];
  }
  return [node.nodeId,0];
}
let publishingSelection=false;
host.documentMoved = function(a,i,b,j,press) {
  if (press && nodes[b] && send(nodes[b],"selectstart",0,0)) {
    selection.removeAllRanges();
    return true;
  }
  publishingSelection=true;
  try {
    if (nodes[a] && nodes[b]) {
      const first=fromTreePoint(nodes[a],i);
      const last=fromTreePoint(nodes[b],j);
      selection.setBaseAndExtent(first[0],first[1],last[0],last[1]);
    } else selection.removeAllRanges();
  } finally { publishingSelection=false; }
  return false;
};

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
  if (typeof host.shell !== "function") return Promise.resolve(0);
  const call = ++nextShellCall;
  return new Promise(resolve => {
    shellCalls.set(call, resolve);
    host.shell(call, op, fields.join("\x1f"));
  });
}
host.shellAnswer = function(call, value) {
  const resolve = shellCalls.get(call);
  if (!resolve) return;
  shellCalls.delete(call);
  resolve(value);
};
let dragTarget = null;

function dragEvent(type, target, x, y, paths) {
  const event = new CoreEvent(type, target);
  event.clientX = event.x = x;
  event.clientY = event.y = y;
  event.dataTransfer = new DataTransfer(paths);
  dispatchEvent(event);
}

// As the web: `dragenter` on the node now under the files, `dragleave` on the one before,
// then `dragover` on the current one.
function dragTo(target, x, y) {
  if (target !== dragTarget) {
    const before = dragTarget;
    dragTarget = target;
    if (target) dragEvent("dragenter", target, x, y, []);
    if (before) dragEvent("dragleave", before, x, y, []);
  }
  if (target) dragEvent("dragover", target, x, y, []);
}

// Menu item callbacks by action id. Each menu (the tray's, the app's, a context menu) owns
// the ids it packed, and drops them when it is replaced or closes.
const menuActions = new Map();
const menuOwners = { tray: [], app: [], context: [] };
let nextMenuAction = 0;
let trayClick = null;
const shortcuts = new Map();
const shortcutIds = new Map();
let nextShortcut = 0;


host.shellEvent = function (kind, a, x, y, text, bytes) {
  if (kind <= 3) {
    const target = nodes[a] ?? rootNode;
    if (kind === 2) {
      const before = dragTarget;
      dragTarget = null;
      if (before) dragEvent("dragleave", before, x, y, []);
    } else if (kind === 3) {
      if (target !== dragTarget) dragTo(target, x, y);
      dragTarget = null;
      if (target) dragEvent("drop", target, x, y, text ? text.split("\n") : []);
    } else {
      dragTo(target, x, y);
    }
  } else if (kind === 4) {
    shortcuts.get(a)?.();
  } else if (kind === 5) {
    trayClick?.({ button: a });
  } else if (kind === 6) {
    const run = menuActions.get(a);
    if (menuOwners.context.includes(a)) closeContextMenu();
    run?.();
  } else if (kind === 7) {
    const notification = notifications.get(a);
    if (!notification) return;
    notifications.delete(a);
    notification._fire("click");
  } else if (kind === 8) {
    const resolve = dialogs.get(a);
    if (!resolve) return;
    dialogs.delete(a);
    resolve(text ? text.split("\n") : []);
  } else if (kind === 9) {
    closeContextMenu();
  } else if (kind === 10) {
    const fullScreen = a === 1;
    if (fullScreen === appWindow.fullScreen) return;
    appWindow.fullScreen = fullScreen;
    appWindow._fire("fullscreenchange", { fullScreen });
  } else if (kind === 11) {
    if (a === appWindow.zoomFactor) return;
    appWindow.zoomFactor = a;
    appWindow._fire("zoomchange", { zoomFactor: a });
  } else if (kind === 20) {
    webViewEvent(a, x, text, bytes);
  }
};

const notifications = new Map();
const NOTIFICATIONS_KEPT = 128;
export class Notification {


  static requestPermission(callback) {
    callback?.("granted");
    return Promise.resolve("granted");
  }

  #listeners = new Map();

  constructor(title, options = {}) {
    this.title = String(title);
    this.body = String(options.body ?? "");
    this.tag = String(options.tag ?? "");
    this.data = options.data ?? null;
    this.onclick = this.onshow = this.onerror = this.onclose = null;
    shellCall(0, [this.title, this.body]).then((id) => {
      if (!id) return this._fire("error");
      notifications.set(id, this);
      if (notifications.size > NOTIFICATIONS_KEPT) notifications.delete(Array.from(notifications.keys())[0]);
      this._fire("show");
    });
  }

  /** The system keeps the notification until the user dismisses it. */
  close() {}

  addEventListener(type, listener) {
    let list = this.#listeners.get(type);
    if (!list) this.#listeners.set(type, (list = []));
    if (!list.includes(listener)) list.push(listener);
  }

  removeEventListener(type, listener) {
    const list = this.#listeners.get(type);
    const index = list ? list.indexOf(listener) : -1;
    if (index >= 0) list.splice(index, 1);
  }

  _fire(type) {
    const event = { type, target: this, currentTarget: this };
    const handler = this["on" + type];
    try {
      if (typeof handler === "function") handler.call(this, event);
      for (const listener of (this.#listeners.get(type) ?? []).slice()) listener.call(this, event);
    } catch (error) {
      reportError(error);
    }
  }
}

Notification.permission="granted";
function hex(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i++) text += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
  return text;
}

// The roles the system implements, by `SystemItem` index; `about` and the others the
// platform has no counterpart for are left out there.
const SYSTEM_ROLES = {
  about: 0, services: 1, hide: 2, hideothers: 3, unhide: 4, quit: 5, close: 6, minimize: 7, zoom: 8,
  togglefullscreen: 9, front: 10, undo: 11, redo: 12, cut: 13, copy: 14, paste: 15, selectall: 16,
};

// Roles JavaScript does itself, with their usual labels and shortcuts.
const SCRIPT_ROLES = {
  resetzoom: { label: "Actual Size", accelerator: "Mod+0", click: () => appWindow.setZoomFactor(1) },
  zoomin: { label: "Zoom In", accelerator: "Mod+Plus", click: () => appWindow.setZoomFactor(zoomStep(1)) },
  zoomout: { label: "Zoom Out", accelerator: "Mod+-", click: () => appWindow.setZoomFactor(zoomStep(-1)) },
};

// Roles that stand for a whole menu, as Electron's.
const MENU_ROLES = {
  appmenu: () => [{ role: "about" }, { type: "separator" }, { role: "services" }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { role: "quit" }],
  filemenu: () => [{ role: IS_MAC ? "close" : "quit" }],
  editmenu: () => [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }],
  viewmenu: () => [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }],
  windowmenu: () => [{ role: "minimize" }, { role: "zoom" }, ...(IS_MAC ? [{ type: "separator" }, { role: "front" }] : [{ role: "close" }])],
};

const IS_MAC = /mac/i.test(globalThis.navigator?.platform ?? "") || globalThis.process?.platform === "darwin";

// A menu shortcut as the host reads it: "" for none, else the key (`c` and a character, `n`
// and a key name) and the modifier bits.
function packAccelerator(accelerator) {
  if (!accelerator) return ",0";
  const parts = String(accelerator).split("+").map((part) => part.trim());
  // "Mod+Plus" and "Mod++" both name the plus key.
  if (parts.at(-1) === "" && parts.at(-2) === "") parts.splice(-2, 2, "+");
  let bits = 0;
  let key = "";
  for (const part of parts) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (modifier !== undefined) bits |= modifier;
    else if (part) key = part;
  }
  const lower = key.toLowerCase();
  const named = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", esc: "Escape", escape: "Escape", return: "Enter", enter: "Enter", tab: "Tab", backspace: "Backspace", delete: "Delete", home: "Home", end: "End", pageup: "PageUp", pagedown: "PageDown" }[lower];
  if (named) return "n" + named + "," + bits;
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(lower)) return "nF" + lower.slice(1) + "," + bits;
  if (lower === "plus") return "c+," + bits;
  if (lower === "space") return "c ," + bits;
  if ([...key].length === 1) return "c" + lower + "," + bits;
  return "," + bits;
}

// `items` as the host's menu lines, with their callbacks kept under `owner`.
function packMenu(items, lines, owner) {
  for (const item of items) {
    if (!item || item.visible === false) continue;
    const role = String(item.role ?? "").toLowerCase();
    if (item.type === "separator") lines.push("S");
    else if (MENU_ROLES[role] && !item.submenu) {
      lines.push("B" + String(item.label ?? role.replace(/menu$/, "").replace(/^./, (c) => c.toUpperCase())).replace(/\n/g, " "));
      packMenu(MENU_ROLES[role](), lines, owner);
      lines.push("E");
    } else if (item.submenu) {
      lines.push("B" + String(item.label ?? "").replace(/\n/g, " "));
      packMenu(item.submenu, lines, owner);
      lines.push("E");
    } else if (SYSTEM_ROLES[role] !== undefined && !item.click) {
      lines.push("R" + SYSTEM_ROLES[role]);
    } else {
      const known = SCRIPT_ROLES[role] ?? {};
      const action = ++nextMenuAction;
      const click = item.click ?? known.click;
      menuActions.set(action, typeof click === "function" ? () => click(item) : () => {});
      menuOwners[owner].push(action);
      const label = String(item.label ?? known.label ?? "").replace(/\n/g, " ");
      lines.push("A" + action + "," + (item.enabled === false ? 0 : 1) + "," + (item.checked ? 1 : 0) + "," + packAccelerator(item.accelerator ?? known.accelerator) + "," + label);
    }
  }
}

function dropMenu(owner) {
  for (const action of menuOwners[owner]) menuActions.delete(action);
  menuOwners[owner] = [];
}

/**
 * Shows an icon in the system tray (the macOS menu bar, the Windows notification area, a
 * StatusNotifierItem on Linux). `icon` is RGBA pixels, as an `ImageData`: `{ width, height,
 * data }`; macOS draws a `template` icon from its alpha in the menu bar's colours. `menu`
 * items are `{ label, click, enabled, checked }`, `{ type: "separator" }` or `{ label,
 * submenu }`. With no menu, `onClick({ button })` runs when the icon is clicked. Calling it
 * again replaces the tray. Resolves to whether the system shows it.
 */
export function setTray({ icon, tooltip = "", template = false, menu = [], onClick = null }) {
  if (!icon || !(icon.width > 0) || !(icon.height > 0) || icon.data?.length !== icon.width * icon.height * 4) {
    throw new TypeError("setTray needs an icon of RGBA pixels: { width, height, data }");
  }
  dropMenu("tray");
  trayClick = typeof onClick === "function" ? onClick : null;
  const lines = [];
  packMenu(menu, lines, "tray");
  const fields = [String(tooltip), icon.width, icon.height, template ? 1 : 0, hex(icon.data), lines.join("\n")];
  return shellCall(1, fields).then((shown) => shown === 1);
}

/** Takes the tray icon away. */
export function removeTray() {
  dropMenu("tray");
  trayClick = null;
  shellCall(2, []);
}

const MODIFIERS = { shift: 1, ctrl: 2, control: 2, alt: 4, option: 4, meta: 8, cmd: 8, command: 8, super: 8, mod: 16, cmdorctrl: 16, commandorcontrol: 16 };
const KEY_NAMES = {
  up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", esc: "Escape", return: "Enter",
  space: " ", plus: "Equal", "=": "Equal", "-": "Minus", ",": "Comma", ".": "Period", "/": "Slash",
  ";": "Semicolon", "'": "Quote", "[": "BracketLeft", "]": "BracketRight", "\\": "Backslash", "`": "Backquote",
};

// "Mod+Shift+K" as the UI Events `code` of the key and the modifier bits; `Mod` (also
// `CmdOrCtrl`) is Command on macOS and Control elsewhere.
function parseShortcut(accelerator) {
  const parts = String(accelerator).split("+").map((part) => part.trim()).filter(Boolean);
  let bits = 0;
  let code = "";
  for (const part of parts) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (modifier !== undefined) {
      bits |= modifier;
      continue;
    }
    const named = KEY_NAMES[part.toLowerCase()] ?? part;
    if (named === " ") code = "Space";
    else if (/^[a-z]$/i.test(named)) code = "Key" + named.toUpperCase();
    else if (/^[0-9]$/.test(named)) code = "Digit" + named;
    else code = named[0].toUpperCase() + named.slice(1);
  }
  if (!code) throw new TypeError("'" + accelerator + "' names no key");
  return { code, bits };
}

/**
 * Runs `callback` when the keys of `accelerator` are pressed, whichever app has focus:
 * `"Mod+Shift+K"`, where `Mod` is Command on macOS and Control elsewhere, and the key is a
 * letter, a digit, a UI Events `code` (`"F5"`, `"ArrowUp"`, `"Slash"`) or a name such as
 * `Space` or `Esc`. Registering it again replaces the callback. Resolves to whether the
 * system took it: another app may hold it, and Wayland has no global shortcuts.
 */
export function registerShortcut(accelerator, callback) {
  const { code, bits } = parseShortcut(accelerator);
  const key = code + "+" + bits;
  let id = shortcutIds.get(key);
  if (id === undefined) shortcutIds.set(key, (id = ++nextShortcut));
  shortcuts.set(id, callback);
  return shellCall(3, [id, code, bits]).then((held) => held === 1);
}

export function unregisterShortcut(accelerator) {
  const { code, bits } = parseShortcut(accelerator);
  const id = shortcutIds.get(code + "+" + bits);
  if (id === undefined) return;
  shortcutIds.delete(code + "+" + bits);
  shortcuts.delete(id);
  shellCall(4, [id]);
}

// File dialogs waiting for `DialogClosed`, by dialog id.
const dialogs = new Map();

function extensionsOf(filters) {
  const all = [];
  for (const filter of filters ?? []) {
    for (const extension of filter.extensions ?? []) {
      if (extension === "*") return "";
      all.push(String(extension).replace(/^\./, ""));
    }
  }
  return all.join(",");
}

function dialog(op, fields) {
  return shellCall(op, fields).then((id) => (id ? new Promise((resolve) => dialogs.set(id, resolve)) : []));
}

/**
 * Opens the system's file dialog, as Electron's `dialog.showOpenDialog`: `properties` takes
 * `openFile`, `openDirectory` and `multiSelections`; `filters` are `{ name, extensions }`
 * without dots (`"*"` for every file). It attaches to the window as a sheet on macOS and never
 * blocks. Resolves to `{ canceled, filePaths }`.
 */
export function showOpenDialog(options = {}) {
  const properties = options.properties ?? ["openFile"];
  const directories = properties.includes("openDirectory");
  const files = properties.includes("openFile") || !directories;
  const flags = (files ? 1 : 0) | (directories ? 2 : 0) | (properties.includes("multiSelections") ? 4 : 0);
  return dialog(5, [String(options.title ?? ""), String(options.defaultPath ?? ""), flags, extensionsOf(options.filters)]).then(
    (filePaths) => ({ canceled: filePaths.length === 0, filePaths }),
  );
}

/**
 * Opens the system's save dialog, as Electron's `dialog.showSaveDialog`. `defaultPath` may
 * name a folder, a file, or both. Resolves to `{ canceled, filePath }`.
 */
export function showSaveDialog(options = {}) {
  const path = String(options.defaultPath ?? "");
  const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const looksLikeFolder = slash === path.length - 1 || !/\.[^./\\]+$/.test(path.slice(slash + 1));
  const directory = looksLikeFolder ? path : path.slice(0, Math.max(slash, 0));
  const name = looksLikeFolder ? "" : path.slice(slash + 1);
  return dialog(6, [String(options.title ?? ""), directory, name, extensionsOf(options.filters)]).then((paths) => ({
    canceled: paths.length === 0,
    filePath: paths[0] ?? "",
  }));
}

/**
 * Replaces the app's menu bar, as Electron's `Menu.setApplicationMenu(Menu.buildFromTemplate(t))`.
 * Items are `{ label, click, accelerator, enabled, checked, type, role, submenu, visible }`.
 * `accelerator` is `"Mod+Shift+K"` (`Mod`, `CmdOrCtrl`: Command on macOS, Control elsewhere).
 * The system roles (`about`, `quit`, `undo`, `copy`, `togglefullscreen`, `minimize`, `front`
 * and so on) are the system's own items; `zoomIn`, `zoomOut` and `resetZoom` zoom the page;
 * `appMenu`, `fileMenu`, `editMenu`, `viewMenu` and `windowMenu` are whole menus. On macOS
 * the first menu is the app menu. Edit shortcuts reach the focused node as keys first.
 */
export function setApplicationMenu(template) {
  dropMenu("app");
  const lines = [];
  packMenu(template ?? [], lines, "app");
  return shellCall(7, [lines.join("\n")]).then(() => undefined);
}

let contextMenuClosed = null;

function closeContextMenu() {
  dropMenu("context");
  const closed = contextMenuClosed;
  contextMenuClosed = null;
  closed?.();
}

/**
 * Opens a native context menu at `x`, `y` (CSS pixels in the window, a `MouseEvent`'s
 * `clientX`/`clientY`), as Electron's `menu.popup()`. Items are as `setApplicationMenu`'s.
 * Resolves when the menu closes, with or without a choice, to `true`; or at once to `false`
 * when the system draws no context menus (Linux, the browser) and the app should draw its own.
 */
export function showContextMenu(template, { x = 0, y = 0 } = {}) {
  closeContextMenu();
  const lines = [];
  packMenu(template ?? [], lines, "context");
  const zoom = appWindow.zoomFactor || 1;
  return shellCall(8, [x * zoom, y * zoom, lines.join("\n")]).then((shown) => {
    if (shown !== 1) {
      dropMenu("context");
      return false;
    }
    return new Promise((resolve) => (contextMenuClosed = () => resolve(true)));
  });
}

/** Puts `text` on the app's dock or taskbar icon (an unread count); `""` takes it off. */
export function setBadge(text) {
  return shellCall(9, [String(text ?? "")]).then((shown) => shown === 1);
}

/** Shows progress from 0 to 1 on the app's dock or taskbar icon; a negative number takes it off. */
export function setProgress(fraction) {
  return shellCall(10, [Number(fraction)]).then((shown) => shown === 1);
}

/** Opens `url` with the system's handler: a web page in the default browser, `mailto:` in the mail app. */
export function openExternal(url) {
  return shellCall(11, [String(url)]).then((opened) => opened === 1);
}

/** Shows the file or folder at `path` selected in Finder, Explorer or the file manager. */
export function showItemInFolder(path) {
  return shellCall(12, [String(path)]).then((shown) => shown === 1);
}

/**
 * Drags the files at `paths` out of the window, as Electron's `webContents.startDrag`, so
 * Finder, a mail draft or a terminal can take them. Call it from a `pointerdown` or
 * `pointermove` listener while the button is down. Resolves to whether the drag started
 * (macOS and Windows drag files out; Linux and the browser do not).
 */
export function startFileDrag(paths) {
  const list = (Array.isArray(paths) ? paths : [paths]).map(String).filter(Boolean);
  return shellCall(13, [list.join("\n")]).then((started) => started === 1);
}

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

function zoomStep(direction) {
  const now = appWindow.zoomFactor;
  if (direction > 0) return ZOOM_STEPS.find((step) => step > now + 0.001) ?? now;
  return ZOOM_STEPS.findLast((step) => step < now - 0.001) ?? now;
}

/**
 * The window the app runs in. `fullScreen` and `zoomFactor` (the page zoom, as Electron's
 * `webFrame.getZoomFactor()`; Mod with `=`, `-` and `0` change it too) are current, and
 * `fullscreenchange` and `zoomchange` say when they change. The title bar is the app's
 * configuration: a transparent one, with the window controls placed in it, comes from
 * `TitleBar.transparent` in its `tasks.silk`.
 */
class AppWindow {
  fullScreen = false;
  zoomFactor = 1;
  #listeners = new Map();

  setFullScreen(on) {
    if (!!on !== this.fullScreen) shellCall(14, [0]);
  }

  toggleFullScreen() {
    shellCall(14, [0]);
  }

  minimize() {
    shellCall(14, [1]);
  }

  /** Shows the window and brings it to the front with keyboard focus. */
  focus() {
    shellCall(14, [2]);
  }

  show() {
    shellCall(14, [2]);
  }

  hide() {
    shellCall(14, [3]);
  }

  setTitle(title) {
    shellCall(14, [4, String(title)]);
  }

  /** Zooms the page, from 0.25 to 5. Resolves to the zoom now. */
  setZoomFactor(zoom) {
    return shellCall(15, [Math.min(5, Math.max(0.25, Number(zoom) || 1))]).then((now) => {
      if (now !== this.zoomFactor) {
        this.zoomFactor = now;
        this._fire("zoomchange", { zoomFactor: now });
      }
      return now;
    });
  }

  getZoomFactor() {
    return this.zoomFactor;
  }

  isFullScreen() {
    return this.fullScreen;
  }

  addEventListener(type, listener) {
    let list = this.#listeners.get(type);
    if (!list) this.#listeners.set(type, (list = []));
    if (!list.includes(listener)) list.push(listener);
  }

  removeEventListener(type, listener) {
    const list = this.#listeners.get(type);
    const index = list ? list.indexOf(listener) : -1;
    if (index >= 0) list.splice(index, 1);
  }

  _fire(type, detail) {
    const event = { type, target: this, ...detail };
    for (const listener of (this.#listeners.get(type) ?? []).slice()) {
      try {
        listener.call(this, event);
      } catch (error) {
        reportError(error);
      }
    }
  }
}

export const appWindow = new AppWindow();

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
    if (this._closed || typeof host.shell !== "function") return Promise.reject(new Error("the web view is closed"));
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
  if (typeof host.shell !== "function") return Promise.resolve();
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
  else shellCall(45, [String(code)]);
}

function makeAbortError(signal) {
  if (signal?.reason !== undefined) return signal.reason;
  const DOMExceptionClass = globalThis.DOMException;
  if (DOMExceptionClass) return new DOMExceptionClass("Aborted", "AbortError");
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function getWorkerThreadsModule() {
  try {
    return globalThis.process?.getBuiltinModule?.("node:worker_threads") ?? null;
  } catch {
    return null;
  }
}

const COMPUTE_NODE_WORKER_SOURCE = `
const wt = typeof require === "function"
  ? require("node:worker_threads")
  : globalThis.process?.getBuiltinModule?.("node:worker_threads");
const port = wt?.parentPort;
if (port) {
  port.on("message", async (msg) => {
    const id = msg?.id;
    try {
      const fn = (0, eval)("(" + msg.fnSource + ")");
      const result = await fn(msg.input);
      port.postMessage({ id, ok: true, result });
    } catch (err) {
      port.postMessage({
        id,
        ok: false,
        message: err && err.message !== undefined ? String(err.message) : String(err),
        name: err && err.name ? String(err.name) : "Error",
        stack: err && err.stack ? String(err.stack) : "",
      });
    }
  });
}
`;

const COMPUTE_WEB_WORKER_SOURCE = `
self.onmessage = async (event) => {
  const msg = event?.data;
  const id = msg?.id;
  try {
    const fn = (0, eval)("(" + msg.fnSource + ")");
    const result = await fn(msg.input);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      message: err && err.message !== undefined ? String(err.message) : String(err),
      name: err && err.name ? String(err.name) : "Error",
      stack: err && err.stack ? String(err.stack) : "",
    });
  }
};
`;

function reviveWorkerError(msg) {
  const ErrorClass = (msg.name && typeof globalThis[msg.name] === "function") ? globalThis[msg.name] : Error;
  const err = new ErrorClass(msg.message ?? "Compute worker failed");
  if (msg.name && err.name !== msg.name) err.name = msg.name;
  if (msg.stack) err.stack = msg.stack;
  return err;
}

class ComputePool {
  constructor() {
    this.workers = [];
    this.idle = [];
    this.queue = [];
    this.nextId = 1;
    this.webWorkerUrl = null;
  }

  maxWorkers() {
    const hw = Number(globalThis.navigator?.hardwareConcurrency) || 4;
    return Math.max(1, Math.min(4, hw - 1));
  }

  spawnSlot() {
    const wt = getWorkerThreadsModule();
    if (wt?.Worker) {
      const w = new wt.Worker(COMPUTE_NODE_WORKER_SOURCE, { eval: true });
      const slot = { kind: "node", worker: w, busy: null, dead: false };
      w.on("message", (msg) => this.#onMessage(slot, msg));
      w.on("error", (err) => this.#onCrash(slot, err));
      w.on("exit", (code) => {
        if (!slot.dead) this.#onCrash(slot, new Error("Compute worker exited with code " + code));
      });
      this.workers.push(slot);
      return slot;
    }
    if (typeof globalThis.Worker === "function" && typeof globalThis.Blob === "function" && typeof globalThis.URL?.createObjectURL === "function") {
      if (!this.webWorkerUrl) {
        this.webWorkerUrl = globalThis.URL.createObjectURL(
          new globalThis.Blob([COMPUTE_WEB_WORKER_SOURCE], { type: "application/javascript" }),
        );
      }
      const w = new globalThis.Worker(this.webWorkerUrl, { type: "module" });
      const slot = { kind: "web", worker: w, busy: null, dead: false };
      w.onmessage = (event) => this.#onMessage(slot, event?.data);
      w.onerror = (event) => this.#onCrash(slot, event?.error ?? new Error(event?.message ?? "Compute worker error"));
      this.workers.push(slot);
      return slot;
    }
    return null;
  }

  #cleanupTask(task) {
    if (task.signal && task.onAbort) {
      task.signal.removeEventListener("abort", task.onAbort);
      task.onAbort = null;
    }
  }

  #onMessage(slot, msg) {
    const task = slot.busy;
    if (!task || !msg || msg.id !== task.id) return;
    slot.busy = null;
    this.#cleanupTask(task);
    if (msg.ok) task.resolve(msg.result);
    else task.reject(reviveWorkerError(msg));
    if (!slot.dead) {
      this.idle.push(slot);
      this.#pump();
    }
  }

  #removeSlot(slot) {
    slot.dead = true;
    const wi = this.workers.indexOf(slot);
    if (wi !== -1) this.workers.splice(wi, 1);
    const ii = this.idle.indexOf(slot);
    if (ii !== -1) this.idle.splice(ii, 1);
  }

  #terminateSlot(slot) {
    this.#removeSlot(slot);
    try {
      slot.worker?.terminate?.();
    } catch {}
  }

  #onCrash(slot, err) {
    const task = slot.busy;
    slot.busy = null;
    this.#terminateSlot(slot);
    if (task) {
      this.#cleanupTask(task);
      task.reject(err instanceof Error ? err : new Error(String(err)));
    }
    this.#pump();
  }

  #dispatch(slot, task) {
    slot.busy = task;
    const msg = { id: task.id, fnSource: task.fnSource, input: task.input };
    try {
      if (task.transfer && task.transfer.length > 0) slot.worker.postMessage(msg, task.transfer);
      else slot.worker.postMessage(msg);
    } catch (err) {
      slot.busy = null;
      this.#cleanupTask(task);
      this.idle.push(slot);
      task.reject(err instanceof Error ? err : new Error(String(err)));
      this.#pump();
    }
  }

  #pump() {
    while (this.queue.length > 0) {
      let slot = this.idle.pop();
      if (!slot && this.workers.length < this.maxWorkers()) slot = this.spawnSlot();
      if (!slot) break;
      const task = this.queue.shift();
      this.#dispatch(slot, task);
    }
  }

  run(fn, input, options) {
    if (typeof fn !== "function") return Promise.reject(new TypeError("compute requires a function"));
    const signal = options?.signal ?? null;
    if (signal?.aborted) return Promise.reject(makeAbortError(signal));

    // When neither Worker nor worker_threads is available, fall back to a microtask so callers
    // still get async settlement in minimal environments without breaking existing semantics.
    if (!getWorkerThreadsModule()?.Worker && typeof globalThis.Worker !== "function") {
      return new Promise((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          reject(makeAbortError(signal));
        };
        if (signal) signal.addEventListener("abort", onAbort, { once: true });
        Promise.resolve()
          .then(() => fn(input))
          .then(
            (value) => {
              if (settled) return;
              settled = true;
              if (signal) signal.removeEventListener("abort", onAbort);
              resolve(value);
            },
            (err) => {
              if (settled) return;
              settled = true;
              if (signal) signal.removeEventListener("abort", onAbort);
              reject(err);
            },
          );
      });
    }

    const fnSource = fn.toString();
    const transfer = Array.isArray(options?.transfer) ? options.transfer : null;
    return new Promise((resolve, reject) => {
      const task = {
        id: this.nextId++,
        fnSource,
        input,
        transfer,
        signal,
        onAbort: null,
        resolve,
        reject,
      };
      if (signal) {
        task.onAbort = () => {
          const qi = this.queue.indexOf(task);
          if (qi !== -1) {
            this.queue.splice(qi, 1);
            this.#cleanupTask(task);
            reject(makeAbortError(signal));
            return;
          }
          for (const slot of this.workers) {
            if (slot.busy === task) {
              slot.busy = null;
              this.#cleanupTask(task);
              this.#terminateSlot(slot);
              reject(makeAbortError(signal));
              this.#pump();
              return;
            }
          }
        };
        signal.addEventListener("abort", task.onAbort, { once: true });
      }
      this.queue.push(task);
      this.#pump();
    });
  }

  terminate() {
    while (this.queue.length > 0) {
      const task = this.queue.shift();
      this.#cleanupTask(task);
      task.reject(makeAbortError(task.signal));
    }
    const copy = this.workers.slice();
    for (const slot of copy) {
      const task = slot.busy;
      slot.busy = null;
      this.#terminateSlot(slot);
      if (task) {
        this.#cleanupTask(task);
        task.reject(makeAbortError(task.signal));
      }
    }
    this.idle.length = 0;
    if (this.webWorkerUrl && typeof globalThis.URL?.revokeObjectURL === "function") {
      try {
        globalThis.URL.revokeObjectURL(this.webWorkerUrl);
      } catch {}
      this.webWorkerUrl = null;
    }
  }
}

let computePool;

/**
 * Runs a pure function off the Document Thread in a pooled bridge-less worker realm.
 */
export function compute(fn, input, options) {
  computePool ??= new ComputePool();
  return computePool.run(fn, input, options);
}

/**
 * Terminates idle and active workers in `@silkui/core`'s pooled compute worker pool.
 */
export function terminateComputePool() {
  computePool?.terminate();
  computePool = undefined;
}
