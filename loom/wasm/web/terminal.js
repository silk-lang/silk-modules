// The guest renders escaped Loom SVG and an accessible announcement log.
// Keep the browser input and its composition alive across frame changes.
const root = document.querySelector("#app");
const screen = document.querySelector("#screen");
const input = document.querySelector("#input");
const {instance: {exports: guest}} = await WebAssembly.instantiateStreaming(fetch("terminal.wasm"));
if (guest.terminal_open() !== 1) throw Error("Unable to start the terminal");
const encoder = new TextEncoder(), decoder = new TextDecoder();
const scratch = new Uint8Array(guest.memory.buffer, guest.terminal_scratch(), 65536);
let frame = 0, scroll = 0, closed = false;
function string(ptr, len) {
  return decoder.decode(new Uint8Array(guest.memory.buffer, ptr, len));
}
function paint() {
  frame = 0;
  if (closed) return;
  const length = guest.terminal_render();
  if (!length) throw Error("Unable to draw the terminal");
  const next = document.createElement("template");
  next.innerHTML = string(guest.terminal_html(), length);
  const old = screen.firstElementChild, current = next.content.firstElementChild;
  if (!old) {
    screen.append(current);
  } else {
    old.firstElementChild.replaceWith(current.firstElementChild);
    const log = old.lastElementChild, additions = current.lastElementChild;
    const kept = new Map(Array.from(log.children, el => [el.dataset.key, el]));
    const names = new Set();
    for (const piece of [...additions.children]) {
      const key = piece.dataset.key;
      names.add(key);
      const prior = kept.get(key);
      if (!prior) log.append(piece);
      else if (prior.textContent !== piece.textContent) prior.replaceWith(piece);
    }
    for (const [key, piece] of kept) if (!names.has(key)) piece.remove();
  }
  const cursor = screen.querySelector('[data-testid="terminal-cursor"]');
  input.style.left = (cursor?.getAttribute("x") ?? 0) + "px";
  input.style.top = (cursor?.getAttribute("y") ?? 0) + "px";
}
function event(kind, value="", x=0, y=0, detail=0, mods=0, button=0) {
  if (closed) return;
  const {read,written} = encoder.encodeInto(value,scratch);
  if (read !== value.length) throw RangeError("Terminal input exceeds 64 KiB");
  const result = guest.terminal_event(kind,x,y,detail,mods,button,written);
  if (result < 0) throw Error("Terminal update failed");
  if (result && !frame) frame = requestAnimationFrame(paint);
  if (!scroll && guest.terminal_autoscroll()) scroll = setTimeout(() => { scroll = 0; event(14); }, 40);
}
function mods(e) { return +e.shiftKey | e.ctrlKey << 1 | e.altKey << 2 | e.metaKey << 3; }
function point(e, kind, detail=0) {
  const box = root.getBoundingClientRect();
  event(kind, "", e.clientX-box.left, e.clientY-box.top, detail, mods(e), e.button);
}
function selection() {
  event(13);
  return string(guest.terminal_copy_ptr(), guest.terminal_copy_len());
}
root.addEventListener("mousedown", e => {
  e.preventDefault();
  input.focus({preventScroll:true});
  point(e, 8, e.detail);
});
window.addEventListener("mouseup", e => point(e,10));
window.addEventListener("mousemove", e => { if (e.buttons) point(e,9); });
root.addEventListener("wheel", e => {
  e.preventDefault();
  point(e, 7, e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? root.clientHeight : 1));
}, {passive:false});
input.addEventListener("focus", () => event(5));
input.addEventListener("blur", () => { event(11); event(6); });
input.addEventListener("input", e => {
  if (e.isComposing || !input.value) return;
  event(2, input.value);
  input.value = "";
});
input.addEventListener("compositionend", () => {
  if (input.value) event(2, input.value);
  input.value = "";
});
input.addEventListener("paste", e => {
  e.preventDefault();
  event(4, e.clipboardData.getData("text/plain"));
});
input.addEventListener("copy", e => {
  e.preventDefault();
  e.clipboardData.setData("text/plain",selection());
});
input.addEventListener("keydown", e => {
  const key = e.key;
  if (e.isComposing || ["Control","Meta","Shift","Alt","CapsLock","Dead","Process"].includes(key)) return;
  const command = e.metaKey || (e.ctrlKey && e.shiftKey);
  if (command && key.toLowerCase() === "v") return;
  if (command && key.toLowerCase() === "c") {
    e.preventDefault();
    const text = selection();
    if (text) navigator.clipboard?.writeText(text).catch(() => {});
    return;
  }
  if (command && key.toLowerCase() === "a") {
    e.preventDefault();
    event(12);
    return;
  }
  if (e.shiftKey && ["PageUp","PageDown"].includes(key)) {
    e.preventDefault();
    event(7,"",0,0,key==="PageUp"?-400:400);
    return;
  }
  if (e.metaKey || e.getModifierState("AltGraph")) return;
  if (e.ctrlKey || e.altKey || Array.from(key).length>1) {
    e.preventDefault();
    event(3,key,0,0,0,mods(e));
  }
});
function resize() {
  const probe = document.querySelector("#probe").getBoundingClientRect();
  event(0,"",probe.width,probe.height);
  event(1,"",root.clientWidth,root.clientHeight);
}
input.focus();
event(5);
resize();
if (!frame) frame=requestAnimationFrame(paint);
const observer = new ResizeObserver(resize);
observer.observe(root);
addEventListener("pagehide", e => {
  if (e.persisted) return;
  closed=true;
  observer.disconnect();
  clearTimeout(scroll);
  cancelAnimationFrame(frame);
  guest.terminal_close();
});
