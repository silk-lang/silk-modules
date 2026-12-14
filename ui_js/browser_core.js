// Loaded in the full UI realm alongside core.js. Adapted from @silkui/core.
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


host.touch = function(kind,node,x,y,extra,cancelable) {
  const event = typeof extra === "number" ? {} : extra;
  event.target = node;
  const bits = typeof extra === "number" ? extra : event.pointerId * 256;
  fillTouch(event,kind,x,y,bits,cancelable===undefined?1:cancelable);
  return event;
};

/** A file dragged in from the desktop, as the web's `File`, with its `path` on disk. */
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
        throw domError("NotSupportedError", "The data already holds an item of type " + format);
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
    if (this._mode !== "readwrite") throw domError("InvalidStateError", "The DataTransfer is read-only now");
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

/** A copy, cut or paste, as the web's `ClipboardEvent`. */
export class ClipboardEvent extends Event {
  constructor(type, init = {}) {
    super(String(type),init);
    this.clipboardData = init.clipboardData ?? null;
  }
}


globalThis.ClipboardEvent = ClipboardEvent;
globalThis.DataTransfer = DataTransfer;
globalThis.Range = Range;
globalThis.Selection = Selection;
globalThis.IntersectionObserver = IntersectionObserver;
globalThis.IntersectionObserverEntry = IntersectionObserverEntry;
globalThis.ResizeObserverEntry = ResizeObserverEntry;
globalThis.ResizeObserver = ResizeObserver;
globalThis.Node = Node;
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
      if (notifications.size > NOTIFICATIONS_KEPT) notifications.delete(notifications.keys().next().value);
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
globalThis.Notification=Notification;

export function memoryUsage() {
  const footprint = native("footprint");
  return footprint ? { footprint, processes: 1 } : null;
}

let lastPresent = null;
let dropped = 0;
const intervals = [];
host.presented = time => {
  if (lastPresent !== null && time > lastPresent) {
    if (intervals.length === 4096) intervals.shift();
    intervals.push(time-lastPresent);
  }
  lastPresent = time;
};
host.reportFrames = (intervalsMs, missed) => {
  dropped += missed;
  for (const ms of intervalsMs) {
    if (intervals.length === 4096) intervals.shift();
    intervals.push(ms);
  }
};
export function frameStats() {
  const data = intervals.slice().sort((x,y)=>x-y);
  const mean = data.length ? data.reduce((x,y)=>x+y,0)/data.length : 0;
  const p = n => data[Math.ceil(data.length*n/100)-1] || 0;
  const stats = { fps:mean?1000/mean:0, mean, p50:p(50), p95:p(95), p99:p(99), max:p(100), frames:data.length, dropped };
  dropped = 0;
  intervals.length = 0;
  return stats;
}

// Character offsets exposed to scripts count UTF-16 code units.
function clampIndex(value, length) {
  const number = Math.trunc(Number(value)) || 0;
  return Math.min(Math.max(number, 0), length);
}
Node.prototype.setSelectionRange = function(start,end,direction="none") {
  end = clampIndex(end,this.value.length);
  this.selectionStart = Math.min(clampIndex(start,this.value.length),end);
  this.selectionEnd = end;
  this.selectionDirection = direction === "backward" ? direction : "forward";
  if (this._kind===2) {
    if (direction==="backward") host.select(this._id,this.selectionEnd,this.selectionStart);
    else host.select(this._id,this.selectionStart,this.selectionEnd);
  }
};
Node.prototype.select = function() { this.setSelectionRange(0,this.value.length); };
Node.prototype.setRangeText = function(replacement,start,end,mode="preserve") {
  replacement = String(replacement);
  const text = this.value;
  let left = this.selectionStart || 0, right = this.selectionEnd || 0;
  if (start === undefined) { start = left; end = right; }
  else if (end === undefined) throw new TypeError("setRangeText needs both start and end");
  else if (Number(start)>Number(end)) throw new RangeError("start is after end");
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
  this.value = text.slice(0,start)+replacement+text.slice(end);
  this.setSelectionRange(left,right,direction);
};

// Keep live endpoints attached to their text node, without retaining ranges.
function endpoint(range,side,node,offset) {
  if (node !== range[side+"Container"]) {
    if (node) {
      if (!node._ranges) node._ranges=[];
      node._ranges.push({ref:new WeakRef(range),side});
    }
    range[side+"Container"]=node;
  }
  range[side+"Offset"]=offset;
}
Range.prototype.setStart=function(node,offset) { endpoint(this,"start",node,offset); };
Range.prototype.setEnd=function(node,offset) { endpoint(this,"end",node,offset); };
Node.prototype.replaceData=function(offset,count,data) {
  const text=this.data;
  if (offset<0 || offset>text.length) throw new RangeError("invalid text offset");
  const end=Math.min(text.length,offset+Math.max(0,count));
  data=String(data);
  if(this._ranges)this._ranges=this._ranges.filter(({ref,side})=>{
    const range=ref.deref();
    if(!range || range[side+"Container"]!==this)return false;
    const field=side+"Offset";
    if(range[field]>end)range[field]+=data.length-(end-offset);
    else if(range[field]>offset)range[field]=offset;
    return true;
  });
  this.data=text.slice(0,offset)+data+text.slice(end);
};
Node.prototype.insertData=function(offset,data) { this.replaceData(offset,0,data); };
Node.prototype.deleteData=function(offset,count) { this.replaceData(offset,count,""); };
Node.prototype.appendData=function(data) { this.replaceData(this.data.length,0,data); };
Range.prototype.extractContents=function() {
  const fragment=createBox();
  fragment.nodeType=11;
  for(const piece of this._pieces()) {
    fragment.append(createText(piece.node.data.slice(piece.first,piece.last)));
    piece.node.deleteData(piece.first,piece.last-piece.first);
  }
  this.collapse(true);
  return fragment;
};

// Clipboard access is limited to the synchronous event dispatch. Returning
// null allows the editor to perform its default action, [] cancels it.
host.clipboardEvent = function(type, target, text, html, png) {
  const node = nodes[target];
  if (!node) return null;
  const data = new DataTransfer();
  if (type === "paste") {
    if (text) data.setData("text/plain", text);
    if (html) data.setData("text/html", html);
    if (png) {
      Object.setPrototypeOf(png, ArrayBuffer.prototype);
      const bytes = new Uint8Array(png);
      const image = FileClass ? new FileClass([bytes], "image.png", {type:"image/png"}) :
        {name:"image.png", type:"image/png", size:bytes.length, arrayBuffer:async () => bytes.buffer};
      data.items.add(image);
    }
    data._mode = "readonly";
  }
  try {
    const event = new ClipboardEvent(type, {bubbles:true, cancelable:true, clipboardData:data});
    if (node.dispatchEvent(event)) return null;
    if (type === "paste") return [];
    return data._entries().map(([mime, value]) => [mime,
      mime === "image/png" ? host.clipboardBytes(value) : value]);
  } finally {
    data._mode = "protected";
  }
};
