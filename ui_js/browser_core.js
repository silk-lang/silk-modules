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
