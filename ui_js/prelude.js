// Adapted from ui-js/src/prelude.js. The embedder supplies a monotonic
// millisecond clock. Jobs requested by a frame wait for the next turn.
globalThis.__ui = __ui;
__ui.nodeObjects = true;
globalThis.window = globalThis;
if (typeof globalThis.encodeURIComponent !== "function") {
  globalThis.encodeURIComponent = value => globalThis.__silkUI(118, String(value));
}
__ui.clock = 0;
__ui.framePending = false;
__ui.timerDue = -1;
let sequence = 0;
let frames = [];
let timers = [];
let jobs = [];
let jobCursor = 0;
__ui.pending = false;
globalThis.performance = { timeOrigin: 0, now: () => __ui.clock };
globalThis.queueMicrotask = function (callback) {
  if (typeof callback !== "function") throw new TypeError("expected a callback");
  jobs.push(callback);
  __ui.pending = true;
};

// Host answers and user jobs share one FIFO, including handlers attached
// before a native operation resolves.
class UiPromise {
  constructor(executor) {
    this._queue = [];
    this._done = false;
    let used = false;
    const finish = (ok, value) => {
      if (used) return;
      used = true;
      this._finish(ok, value);
    };
    try { executor(value => finish(true, value), reason => finish(false, reason)); }
    catch (error) { finish(false, error); }
  }
  _finish(ok, value) {
    if (this._done) return;
    if (ok && value === this) return this._finish(false, new TypeError("recursive promise"));
    if (ok && value && typeof value.then === "function") {
      try { value.then(v => this._finish(true, v), e => this._finish(false, e)); }
      catch (error) { this._finish(false, error); }
      return;
    }
    this._done = true;
    this._ok = ok;
    this._value = value;
    for (const run of this._queue) queueMicrotask(run);
    this._queue = [];
  }
  then(done, failed) {
    return new UiPromise((resolve, reject) => {
      const run = () => {
        const fn = this._ok ? done : failed;
        try {
          if (typeof fn === "function") resolve(fn(this._value));
          else if (this._ok) resolve(this._value);
          else reject(this._value);
        } catch (error) { reject(error); }
      };
      if (this._done) queueMicrotask(run);
      else this._queue.push(run);
    });
  }
  catch(failed) { return this.then(undefined, failed); }
}
UiPromise.resolve = value => value instanceof UiPromise ? value : new UiPromise(resolve => resolve(value));
UiPromise.reject = error => new UiPromise((resolve, reject) => reject(error));
globalThis.Promise = UiPromise;
__ui.flush = function () {
  do {
    while (jobCursor < jobs.length) jobs[jobCursor++]();
    if (__ui.afterJobs) __ui.afterJobs();
  } while (jobCursor < jobs.length);
  jobCursor = 0;
  jobs = [];
  __ui.framePending = frames.length > 0;
  __ui.pending = __ui.framePending || timers.length > 0;
};
globalThis.requestAnimationFrame = function (callback) {
  if (typeof callback !== "function") throw new TypeError("expected a frame callback");
  const id = ++sequence;
  frames.push({ id, callback });
  __ui.framePending = true;
  __ui.pending = true;
  return id;
};
globalThis.cancelAnimationFrame = function (id) {
  frames = frames.filter(f => f.id !== id);
  __ui.framePending = frames.length > 0;
};
function schedule(fn, delay, repeat, args) {
  if (typeof fn !== "function") throw new TypeError("expected a timer callback");
  const id = ++sequence;
  const wait = Math.max(0, Number(delay) || 0);
  const due = __ui.clock + wait;
  timers.push({ id, fn, wait, due, repeat, args });
  if (__ui.timerDue < 0 || due < __ui.timerDue) __ui.timerDue = due;
  __ui.pending = true;
  return id;
}
globalThis.setTimeout = (fn, delay, ...args) => schedule(fn, delay, false, args);
globalThis.setInterval = (fn, delay, ...args) => schedule(fn, delay, true, args);
globalThis.clearTimeout = globalThis.clearInterval = function (id) {
  timers = timers.filter(t => t.id !== id);
  nextTimer();
};
function nextTimer() {
  let due = -1;
  for (const t of timers) if (due < 0 || t.due < due) due = t.due;
  __ui.timerDue = due;
}
__ui.advance = function (now, frame = true) {
  const clock = Math.max(__ui.clock, now);
  __ui.clock = clock;
  __ui.flush();
  // A stalled event loop may have more than one expired deadline. Take
  // a snapshot so callbacks registered by a timer wait for another turn.
  const due = __ui.timerDue < 0 || __ui.timerDue > clock ? [] : timers.filter(t => t.due <= clock);
  if (due.length > 1) due.sort((a,b) => a.due - b.due || a.id - b.id);
  for (const t of due) {
    if (t.due <= clock && timers.includes(t)) {
      if (t.repeat) t.due = clock + t.wait;
      else clearTimeout(t.id);
      t.fn.apply(undefined, t.args);
      __ui.flush();
    }
  }
  nextTimer();
  if (!frame) return __ui.pending;
  if (__ui.presented) __ui.presented(clock);
  const current = frames;
  frames = [];
  for (const f of current) {
    f.callback(clock);
    __ui.flush();
  }
  if (__ui.observe) __ui.observe();
  __ui.flush();
  return __ui.pending;
};
__ui.send = function (kind, target, x, y, extra) {
  const prevent = typeof __ui.dispatch === "function" && __ui.dispatch(kind, target, x, y, extra);
  __ui.takeError?.();
  __ui.flush();
  return !!prevent;
};

// The raw counter fixture uses get, set, has and delete with arbitrary keys.
globalThis.Map = class {
  constructor(entries) {
    this.keys_ = [];
    this.values_ = [];
    if (entries) for (const pair of entries) this.set(pair[0], pair[1]);
  }
  get size() { return this.keys_.length; }
  has(k) { return this.keys_.includes(k); }
  get(k) { const i = this.keys_.indexOf(k); return i < 0 ? undefined : this.values_[i]; }
  set(k, v) {
    const i = this.keys_.indexOf(k);
    if (i < 0) { this.keys_.push(k); this.values_.push(v); }
    else this.values_[i] = v;
    return this;
  }
  delete(k) {
    const i = this.keys_.indexOf(k);
    if (i < 0) return false;
    this.keys_ = this.keys_.filter((v,j) => i !== j);
    this.values_ = this.values_.filter((v,j) => i !== j);
    return true;
  }
  clear() { this.keys_ = []; this.values_ = []; }
  keys() { return this.keys_.slice(); }
  values() { return this.values_.slice(); }
};
