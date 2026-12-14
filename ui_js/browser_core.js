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
    if (node.dispatchEvent(event)) {
      const editable=type==="paste" && editingHostOf(node);
      if (editable) editor().paste(editable,data);
      return null;
    }
    if (type === "paste") return [];
    return data._entries().map(([mime, value]) => [mime,
      mime === "image/png" ? host.clipboardBytes(value) : value]);
  } finally {
    data._mode = "protected";
  }
};
