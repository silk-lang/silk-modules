// Browser adapter for the Silk canvas guest. Silk owns layout, style
// selection, focus and pointer capture. The host paints in CSS pixels.
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const rgba = color => "#" + (color >>> 0).toString(16).padStart(8, "0");
const modifiers = e => Number(e.shiftKey) + 2 * e.ctrlKey + 4 * e.altKey + 8 * e.metaKey;

async function start({canvas, title, wasm = "./loom-canvas.wasm", onError = console.error}, sources, updatePath, runtime) {
  const ctx = canvas.getContext("2d");
  const controls = new AbortController();
  const options = {signal: controls.signal};
  const boxes = new Map();
  let guest, timer, observer, pending = 0, closed = false, previous = null;
  function draw(id, x, y, width, height, fill, border, weight, radius, color, size, ptr, len) {
    const text = len ? decoder.decode(new Uint8Array(guest.memory.buffer, ptr, len)) : "";
    boxes.set(id, {x, y, width, height, fill: fill >>> 0, color: color >>> 0, text});
    if (width <= 0 || height <= 0) return;
    ctx.save();
    const half = Math.min(weight, width, height) / 2;
    ctx.beginPath();
    ctx.roundRect(x + half, y + half, width - half * 2, height - half * 2, Math.max(0, radius - half));
    if (fill & 255) {
      ctx.fillStyle = rgba(fill);
      ctx.fill();
    }
    if (weight && (border & 255)) {
      ctx.strokeStyle = rgba(border);
      ctx.lineWidth = weight;
      ctx.stroke();
    }
    if (text) {
      ctx.clip();
      ctx.fillStyle = rgba(color);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = size + "px system-ui, sans-serif";
      ctx.fillText(text, x + width / 2, y + height / 2);
    }
    ctx.restore();
  }
  if (typeof wasm === "string" || wasm instanceof URL) wasm = await fetch(wasm);
  if (wasm instanceof Response) {
    if (!wasm.ok) throw new Error(wasm.statusText);
    wasm = await wasm.arrayBuffer();
  }
  const env = Object.assign(Object.create(Math), {draw, logf: Math.log, fabs: Math.abs, fmod: (x, y) => x % y});
  const result = await WebAssembly.instantiate(wasm, {env});
  guest = (result.instance ?? result).exports;
  const check = code => {
    if (code < 0) throw new Error("Loom canvas guest failed with code " + code);
    return code;
  };
  check(guest.open_canvas());
  function send(text) {
    const bytes = typeof text === "string" ? encoder.encode(text) : new Uint8Array(text);
    const ptr = guest.reserve_canvas(bytes.byteLength);
    if (!ptr) throw new RangeError("Invalid canvas input size");
    new Uint8Array(guest.memory.buffer, ptr, bytes.length).set(bytes);
  }
  function frame() {
    pending = 0;
    if (closed) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = window.devicePixelRatio || 1;
    const width = Math.ceil(rect.width * scale), height = Math.ceil(rect.height * scale);
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
    }
    check(guest.resize_canvas(rect.width, rect.height));
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    check(guest.frame_canvas());
  }
  function invalidate() {
    if (!pending && !closed) pending = requestAnimationFrame(frame);
  }
  function replace(index, source, compiled = !runtime) {
    if (closed) throw new Error("Canvas is closed");
    send(source);
    check(guest.sheet_canvas(index, Number(compiled)));
    invalidate();
  }
  async function poll() {
    try {
      const response = await fetch(updatePath, {cache: "no-store", ...options});
      if (!response.ok) throw new Error(response.statusText);
      const next = new Uint8Array(await response.arrayBuffer());
      if (!previous || previous.length !== next.length || next.some((b, i) => previous[i] !== b)) {
        replace(sources.length, next);
        previous = next;
      }
    } catch (error) {
      if (!closed) onError(error);
    } finally {
      if (!closed) timer = setTimeout(poll, 500);
    }
  }
  function close() {
    if (closed) return;
    closed = true;
    controls.abort();
    observer?.disconnect();
    clearTimeout(timer);
    cancelAnimationFrame(pending);
    check(guest.close_canvas());
    boxes.clear();
  }
  try {
    for (let i = 0; i < sources.length; i++) {
      send(sources[i]);
      check(guest.sheet_canvas(i, Number(!runtime)));
    }
    if (title) document.title = title;
    frame();
    observer = new ResizeObserver(invalidate);
    observer.observe(canvas);
    window.addEventListener("resize", invalidate, options);
    for (const [op, name] of ["pointermove", "pointerdown", "pointerup", "pointerleave", "pointercancel"].entries()) {
      canvas.addEventListener(name, e => {
        if (!e.isPrimary || ((op === 1 || op === 2) && e.button !== 0)) return;
        if (op === 1) {
          canvas.focus();
          canvas.setPointerCapture(e.pointerId);
        }
        const rect = canvas.getBoundingClientRect();
        const code = check(guest.pointer_canvas(op, e.clientX - rect.x, e.clientY - rect.y, modifiers(e)));
        if (code === 2) e.preventDefault();
        if (code || op !== 0) invalidate();
      }, options);
    }
    for (const name of ["keydown", "keyup"]) {
      canvas.addEventListener(name, e => {
        if (e.isComposing || !e.key) return;
        send(e.key);
        const code = check(guest.key_canvas(modifiers(e), Number(name === "keyup"), Number(e.repeat)));
        if (code === 2 || ["Tab", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
        invalidate();
      }, options);
    }
    if (updatePath) poll();
    return {boxes, close, replace, invalidate};
  } catch (error) { close(); throw error; }
}

export const main = settings => start(settings, [], "", false);
export const mainWithSheets = (settings, sources) => start(settings, sources, "", false);
export const mainWithSheetUpdates = (settings, sources, path) => start(settings, sources, path, false);
export const mainWithRuntimeSheets = (settings, sources, path = "") => start(settings, sources, path, true);
