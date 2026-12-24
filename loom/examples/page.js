// Reuse existing elements for focus, browser-managed selections, composition
// and scrolling. Stable keys let a filtered or deleted row move in place.
(() => {
  const main = document.querySelector("main");
  const editing = new WeakMap();
  let serial = 0;
  let queue = Promise.resolve();
  let timer;

  function patch(parent, next, seq) {
    let cursor = parent.firstChild;
    const keyed = new Map();
    for (const child of parent.children)
      if (child.hasAttribute("data-key")) keyed.set(child.dataset.key, child);
    for (const item of [...next.childNodes]) {
      const key = item.dataset?.key;
      if (key !== undefined && keyed.has(key) && keyed.get(key) !== cursor) {
        parent.insertBefore(keyed.get(key), cursor);
        cursor = keyed.get(key);
      }
      if (!cursor || item.nodeName !== cursor.nodeName || key !== cursor.dataset?.key) {
        parent.insertBefore(item, cursor);
        continue;
      }
      if (item.nodeType === Node.TEXT_NODE) {
        if (cursor.data !== item.data) cursor.data = item.data;
      } else {
        for (const attr of cursor.getAttributeNames()) {
          if (!item.hasAttribute(attr) && !(attr === "open" && cursor.matches("dialog"))) cursor.removeAttribute(attr);
        }
        for (const attr of item.attributes) {
          if (cursor.getAttribute(attr.name) !== attr.value) cursor.setAttribute(attr.name, attr.value);
        }
        patch(cursor, item, seq);
        if (cursor.matches("input,textarea") && !(editing.get(cursor) > seq)) {
          if (cursor.type === "checkbox") cursor.checked = item.checked;
          else if (cursor.value !== item.value) cursor.value = item.value;
        }
      }
      cursor = cursor.nextSibling;
    }
    while (cursor) {
      const nextNode = cursor.nextSibling;
      cursor.remove();
      cursor = nextNode;
    }
  }

  function send(name, index = 0, text = "") {
    const seq = ++serial;
    queue = queue.then(async () => {
      const markup = await sendToSilk(name, index, text);
      if (!markup) return;
      const template = document.createElement("template");
      template.innerHTML = markup;
      const rows = main.querySelector("[data-scroll]");
      if (name === "scroll") {
        if (rows) patch(rows, template.content, seq);
        return;
      }
      patch(main, template.content, seq);
      const dialog = main.querySelector("dialog");
      if (dialog && !dialog.open) dialog.showModal();
      main.querySelector("[data-focus]")?.focus({ preventScroll: true });
      const newRows = main.querySelector("[data-scroll]");
      if (newRows && newRows !== rows) newRows.scrollTop = Number(newRows.dataset.offset);
      const running = main.querySelector('[data-counter="running"]');
      if (running && !timer) timer = setInterval(() => send("advance", performance.now()), 100);
      if (!running && timer) { clearInterval(timer); timer = null; }
    });
    return seq;
  }
  window.idle = () => queue;
  document.addEventListener("input", e => {
    const el = e.target;
    if (!el.dataset.bind || e.isComposing) return;
    const arg = el.dataset.id ?? (el.type === "checkbox" ? Number(el.checked) : el.type === "range" ? el.valueAsNumber : 0);
    if (el.type === "range") el.closest("label").querySelector("output").value = el.value;
    editing.set(el, send(el.dataset.bind, arg, el.type === "text" || el.type === "textarea" ? el.value : ""));
  });
  document.addEventListener("compositionend", e => {
    if (e.target.dataset.bind) editing.set(e.target, send(e.target.dataset.bind, 0, e.target.value));
  });

  function dismiss(popup) { send(popup.dataset.dismiss, 0, "Escape"); }
  document.addEventListener("click", e => {
    const el = e.target.closest("[data-loom-action]");
    const popup = main.querySelector("[data-dismiss]");
    if (popup && !popup.closest(".anchor").contains(e.target)) dismiss(popup);
    if (e.target.matches("dialog")) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) send("cancel");
    }
    if (!el || el.disabled) return;
    send(el.dataset.loomAction, main.querySelector("[data-counter]") ? performance.now() : Number(el.dataset.index || 0));
  });
  document.addEventListener("keydown", e => {
    if (e.isComposing || e.repeat) return;
    const el = e.target;
    const key = e.key;
    const dialog = main.querySelector("dialog[open]");
    const popup = main.querySelector("[data-dismiss]");
    const keys = el.closest("[data-keys]")?.dataset.keys;
    if (dialog && key === "Tab") {
      const buttons = [...dialog.querySelectorAll("button")];
      buttons[(buttons.indexOf(el) + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
    } else if (dialog && key === "Escape") send("cancel");
    else if (popup && (key === "Escape" || key === "Tab")) dismiss(popup);
    else if (e.ctrlKey && key === "n" && main.querySelector("[data-todo]")) send("add");
    else if (main.querySelector("[data-counter]") && (e.ctrlKey ? key === "r" : ["ArrowUp", "ArrowDown"].includes(key))) send("key", performance.now(), key);
    else if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (el.matches('input[type="range"][data-bind]') && (key === "PageUp" || key === "PageDown")) {
      // Loom advances by ten steps. Chromium otherwise advances by ten
      // percent of the range, which disagrees for non-unit steps.
      const old = el.value;
      if (key === "PageUp") el.stepUp(10);
      else el.stepDown(10);
      if (el.value !== old) el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    else if (key === "Enter" && el.dataset.enter) send(el.dataset.enter);
    else if (key === "ArrowDown" && el.dataset.down) send(el.dataset.down);
    else if (keys && (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(key) ||
             (popup && (key === "Enter" || key === " ")))) send(keys, 0, key === " " ? "Enter" : key);
    else return;
    e.preventDefault();
  });
  let scrolling = false;
  document.addEventListener("scroll", e => {
    const el = e.target;
    if (!el.dataset?.scroll || scrolling) return;
    scrolling = true;
    requestAnimationFrame(() => {
      scrolling = false;
      if (el.isConnected) send(el.dataset.scroll, Math.max(0, Math.round(el.scrollTop)));
    });
  }, true);
})();
