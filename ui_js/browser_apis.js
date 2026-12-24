// Shared browser APIs from ui-js. Evaluate optional constructors lazily
// in the current realm so script values do not escape their VM.
(function(native) {
  native.now = () => native.clock;
  native.log = (level,line) => { if (!__silkUI(200, level, line)) print(line); };
  native.random = () => __silkUI("random");
  native.cpus = () => __silkUI("cpus");
  native.battery = () => 0;
  native.matchMedia = query => __silkUI(202,String(query),globalThis.innerWidth||800,globalThis.innerHeight||600);
  native.scale = () => __silkUI(201);
  native.devSend = line => __silkUI(207, String(line));
  native.devReload = () => __silkUI(208);
  native.markdown = (text, flags) => __silkUI(212, String(text), Number(flags));
  native.imageDecode = bytes => __silkUI(209, bytes);
  native.geometry = index => __silkUI(210, index);
  native.imageTake = bytes => __silkUI(211, bytes);
  native.clipboardRead = id => __silkUI(203, id) || queueMicrotask(() => native.clipboard(id,native.clipboardText));
  native.clipboardWrite = (id,value) => {
    if (__silkUI(204, id, value)) return;
    native.clipboardText = value;
    native.clipboardHeader = undefined;
    queueMicrotask(() => native.clipboard(id));
  };
  native.clipboardReadItem = id => __silkUI(205, id) || queueMicrotask(() => native.clipboardItem(id,native.clipboardHeader||"",native.clipboardBody||""));
  native.clipboardWriteItem = (id,header,body) => {
    if (__silkUI(206, id, header, body)) return;
    native.clipboardHeader = header;
    native.clipboardBody = body;
    native.clipboardText = undefined;
    queueMicrotask(() => native.clipboard(id));
  };
  globalThis.performance = { timeOrigin: Date.now() - native.now(), now: () => native.now() };



  function show(value, depth) {
    if (typeof value === "string") return depth === 0 ? value : JSON.stringify(value);
    if (typeof value === "function") return "[Function " + (value.name || "anonymous") + "]";
    if (typeof value !== "object" || value === null) return String(value);
    if (value instanceof Error) return value.stack ? String(value) + "\n" + value.stack : String(value);
    if (depth > 2) return Array.isArray(value) ? "[Array]" : "[Object]";
    if (Array.isArray(value)) return "[" + value.map((item) => show(item, depth + 1)).join(", ") + "]";
    const parts = Object.keys(value).map((key) => key + ": " + show(value[key], depth + 1));
    return parts.length ? "{ " + parts.join(", ") + " }" : "{}";
  }

  // Lines inside `console.group` are indented two spaces a level.
  const shared = { groups: 0, show, log: null };
  const log = (shared.log = (level) => (...values) => native.log(level, "  ".repeat(shared.groups) + values.map((value) => show(value, 0)).join(" ")));
  globalThis.console = {
    debug: log(0),
    log: log(1),
    info: log(1),
    warn: log(2),
    error: log(3),
    trace: log(1),
    assert(condition, ...values) {
      if (!condition) native.log(3, "Assertion failed" + (values.length ? ": " + values.map((value) => show(value, 0)).join(" ") : ""));
    },
  };

  // The rest of the web APIs (web_apis.js) are evaluated on their first use: parsing them
  // in every realm would make every app start slower.
  let web = null;
  const api = () => (web ??= __silkUI("web")()(native, shared));
  const forward = (object, part, names) => {
    for (const name of names) object[name] = (...args) => api()[part][name](...args);
  };
  forward(globalThis.console, "console", ["dir", "table", "group", "groupCollapsed", "groupEnd", "time", "timeLog", "timeEnd", "count", "countReset"]);
  forward(globalThis.performance, "performance", ["mark", "measure", "getEntries", "getEntriesByName", "getEntriesByType", "clearMarks", "clearMeasures"]);
  globalThis.performance.toJSON = () => ({ timeOrigin: globalThis.performance.timeOrigin });
  const own = (name, value) => Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  for (const name of ["Blob", "File", "FormData", "SubmitEvent", "FormDataEvent", "setImmediate", "clearImmediate", "requestIdleCallback", "cancelIdleCallback", "atob", "btoa", "TextEncoder", "TextDecoder", "crypto", "Event", "CustomEvent", "PromiseRejectionEvent", "EventTarget", "MediaQueryList", "MediaQueryListEvent", "AbortController", "AbortSignal", "BatteryManager"]) {
    Object.defineProperty(globalThis, name, {
      get: () => {
        const value = api()[name];
        own(name, value);
        return value;
      },
      set: (value) => own(name, value),
      configurable: true,
    });
  }

  globalThis.reportError = (error) => native.log(3, "Uncaught " + show(error, 0));

  // `devicePixelRatio` and `matchMedia` answer for the window's last frame; the host calls
  // `native.media` when that changes, for the lists' `change` events.
  Object.defineProperty(globalThis, "devicePixelRatio", { get: () => native.scale(), set: (value) => own("devicePixelRatio", value), configurable: true });
  globalThis.matchMedia = (query) => api().matchMedia(query);
  native.media = () => web?.mediaChanged();

  // The global object as an event target, for `unhandledrejection`, the one event a realm
  // sends it. The host asks `native.rejected` before it reports a rejection nothing handled.
  let windowTarget = null;
  const target = () => (windowTarget ??= new globalThis.EventTarget());
  globalThis.addEventListener = (...args) => target().addEventListener(...args);
  globalThis.removeEventListener = (...args) => windowTarget?.removeEventListener(...args);
  globalThis.dispatchEvent = (event) => target().dispatchEvent(event);
  native.rejected = (promise, reason) =>
    windowTarget !== null && !windowTarget.dispatchEvent(new globalThis.PromiseRejectionEvent("unhandledrejection", { promise, reason, cancelable: true }));
  let clipboardApi = null;
  const clip = () => (clipboardApi ??= __silkUI("clipboard")()(native));
  const clipboard = {};
  for (const name of ["readText", "writeText", "read", "write"]) clipboard[name] = (...args) => clip().clipboard[name](...args);
  Object.defineProperty(globalThis, "ClipboardItem", {
    get: () => {
      const value = clip().ClipboardItem;
      Object.defineProperty(globalThis, "ClipboardItem", { value, writable: true, configurable: true });
      return value;
    },
    set: (value) => Object.defineProperty(globalThis, "ClipboardItem", { value, writable: true, configurable: true }),
    configurable: true,
  });
  if (typeof globalThis.navigator !== "object" || globalThis.navigator === null) globalThis.navigator = {};
  Object.defineProperty(globalThis.navigator, "clipboard", { value: clipboard, enumerable: true, configurable: true });
  Object.defineProperty(globalThis.navigator, "hardwareConcurrency", { value: native.cpus(), enumerable: true, configurable: true });
  Object.defineProperty(globalThis.navigator, "getBattery", { value: () => api().getBattery(), writable: true, configurable: true });
})(__ui);

// A rejection is reported only if no handler was installed before the end
// of the microtask checkpoint. Attaching a catch in that turn suppresses it.
const rejected = new Map();
__ui.trackRejection = (promise,handled) => {
  if (handled) rejected.delete(promise);
  else { rejected.set(promise,promiseState(promise).value); __ui.pending = true; }
};
__ui.afterJobs = () => {
  if (!rejected.size) return;
  const pending = Array.from(rejected);
  rejected.clear();
  for (const [promise,reason] of pending) {
    if (!__ui.rejected(promise,reason)) __ui.log(3, "Uncaught (in promise) " + String(reason));
  }
};

for (const C of [Uint8Array,Int8Array,Uint8ClampedArray,Uint16Array,Int16Array,Uint32Array,Int32Array,Float32Array,Float64Array,BigInt64Array,BigUint64Array]) {
  if (!C.prototype.some) Object.defineProperty(C.prototype,"some",{configurable:true,writable:true,value:function(fn,receiver){
    if (typeof fn !== "function") throw new TypeError("expected a callback");
    const length=this.length;
    for(let i=0;i<length;i++)if(fn.call(receiver,this[i],i,this))return true;
    return false;
  }});
}
