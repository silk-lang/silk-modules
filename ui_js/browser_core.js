// Loaded in the full UI realm alongside core.js. Adapted from @silkui/core.
globalThis.Range = Range;
globalThis.Selection = Selection;
globalThis.IntersectionObserver = IntersectionObserver;
globalThis.IntersectionObserverEntry = IntersectionObserverEntry;
globalThis.ResizeObserverEntry = ResizeObserverEntry;
globalThis.ResizeObserver = ResizeObserver;
globalThis.Node = Node;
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
