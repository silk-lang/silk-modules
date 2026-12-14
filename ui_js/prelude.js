// Adapted from ui-js/src/prelude.js. The embedder supplies a monotonic
// millisecond clock. Jobs requested by a frame wait for the next turn.
globalThis.__ui = __ui;
globalThis.window = globalThis;
let clock = 0;
let sequence = 0;
let frames = [];
let timers = [];
let jobs = [];
__ui.pending = false;
globalThis.performance = { timeOrigin: 0, now: () => clock };
globalThis.queueMicrotask = function (callback) {
  if (typeof callback !== "function") throw new TypeError("expected a callback");
  jobs.push(callback);
  __ui.pending = true;
};

// Immediate promise jobs for UI handlers. Fulfilled chains and rejected
// jobs are settled by the same FIFO as queueMicrotask.
function settled(ok, value) {
  return {
    then(done, failed) {
      const next = [];
      let result;
      let complete = false;
      queueMicrotask(() => {
        const fn = ok ? done : failed;
        try {
          const output = typeof fn === "function" ? fn(value) : value;
          result = typeof fn === "function" ? Promise.resolve(output) : settled(ok, value);
        } catch (e) { result = settled(false, e); }
        complete = true;
        for (const pair of next) result.then(pair[0], pair[1]);
      });
      return {
        then(a, b) { if (complete) return result.then(a, b); next.push([a, b]); },
        catch(b) { return this.then(undefined, b); },
      };
    },
    catch(fn) { return this.then(undefined, fn); },
  };
}
globalThis.Promise = {
  resolve(value) { return value && typeof value.then === "function" ? value : settled(true, value); },
  reject(value) { return settled(false, value); },
};
__ui.flush = function () {
  for (let i = 0; i < jobs.length; i++) jobs[i]();
  jobs = [];
  __ui.pending = frames.length > 0 || timers.length > 0;
};
globalThis.requestAnimationFrame = function (callback) {
  if (typeof callback !== "function") throw new TypeError("expected a frame callback");
  const id = ++sequence;
  frames.push({ id, callback });
  __ui.pending = true;
  return id;
};
globalThis.cancelAnimationFrame = function (id) {
  frames = frames.filter(f => f.id !== id);
};
function schedule(fn, delay, repeat, args) {
  if (typeof fn !== "function") throw new TypeError("expected a timer callback");
  const id = ++sequence;
  const wait = Math.max(0, Number(delay) || 0);
  timers.push({ id, fn, wait, due: clock + wait, repeat, args });
  __ui.pending = true;
  return id;
}
globalThis.setTimeout = (fn, delay, ...args) => schedule(fn, delay, false, args);
globalThis.setInterval = (fn, delay, ...args) => schedule(fn, delay, true, args);
globalThis.clearTimeout = globalThis.clearInterval = function (id) {
  timers = timers.filter(t => t.id !== id);
};
__ui.advance = function (now) {
  clock = Math.max(clock, now);
  __ui.flush();
  const due = timers.slice();
  for (const t of due) {
    if (t.due <= clock && timers.includes(t)) {
      if (t.repeat) t.due = clock + t.wait;
      else clearTimeout(t.id);
      t.fn.apply(undefined, t.args);
      __ui.flush();
    }
  }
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
