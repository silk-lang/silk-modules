// Browser services for the SilkUI guide examples. All model changes,
// including file/worker completions, go through the Silk guest. `mount`
// runs one example in `shell`, which stands for the page body: the whole
// page for guide.mjs, or a shadow root inside a guide page.
const apps = ["album", "pad", "dice", "search", "swatches", "hello",
  "tree", "card", "clicker", "field", "remote", "plans-sheet", "inbox-tailwind", "board", "plans-tailwind", "badge",
  "stopwatch", "order", "menu", "pages", "todo", "focus-1", "focus-2", "focus-3", "focus-4"];
const compiled = new Map();

// Options: shell (element with a <main>), requested app, base URL of the
// guide build, live (in-memory files and an inline preview), page (owns
// the document's title, address and lifetime), tell (status callback) and
// styles (where an extra stylesheet goes). Returns a function that stops it.
export async function mount({ shell, requested, base, live = false, page = false, tell = () => {}, styles = document.head }) {
  let savedNote = "";
  let title = "";
  const listeners = [];
  function listen(target, kind, handler) {
    target.addEventListener(kind, handler);
    listeners.push([target, kind, handler]);
  }
  function setTitle(value) {
    title = value;
    if (page) document.title = value;
  }
  const app = new Map([["counter", "hello"], ["plans", "plans-sheet"]]).get(requested) || requested;
  shell.dataset.app = app;
  if (live) shell.classList.add("live");
  if (app === "inbox-tailwind" || app === "plans-tailwind") {
    shell.classList.add("utility");
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL(app.split("-")[0] + ".tailwind.css", base).href;
    await new Promise((resolve, reject) => {
      link.onload = resolve;
      link.onerror = reject;
      styles.append(link);
    });
  }
  const root = shell.querySelector("main");
  const wasm = new URL("guide.wasm", base).href;
  if (!compiled.has(wasm)) compiled.set(wasm, WebAssembly.compileStreaming(fetch(wasm)));
  const module = await compiled.get(wasm);
  const { exports: guest } = new WebAssembly.Instance(module);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const template = document.createElement("template");
  let preview;
  let job;
  let closed = false;
  let timer;
  function schedule() {
    const ms = Number(root.firstElementChild?.dataset.timer || 0);
    if (!ms && timer) {
      clearInterval(timer);
      timer = null;
    } else if (ms && !timer) {
      let last = performance.now();
      timer = setInterval(() => {
        const elapsed = Math.floor((performance.now() - last + 1) / ms);
        if (elapsed < 1) return;
        last += elapsed * ms;
        const now = new Date();
        send("tick", elapsed, "", now.getHours() * 60 + now.getMinutes());
      }, ms);
    }
  }

  function read(note = 0) {
    return decoder.decode(new Uint8Array(guest.memory.buffer, guest.guide_data(note), guest.guide_length(note)));
  }

  // Preserve keyed thumbnails, text field identity, selections and undo
  // history. Unchanged image URLs never get re-assigned.
  function patch(parent, next) {
    let cursor = parent.firstChild;
    const keyed = new Map();
    for (const child of parent.children)
      if (child.dataset.key != null) keyed.set(child.dataset.key, child);
    for (const item of [...next.childNodes]) {
      const key = item.dataset?.key;
      if (key != null && keyed.has(key) && keyed.get(key) !== cursor)
        cursor = parent.insertBefore(keyed.get(key), cursor);
      if (!cursor || item.nodeName !== cursor.nodeName || key !== cursor.dataset?.key) {
        parent.insertBefore(item, cursor);
        continue;
      }
      if (item.nodeType === Node.TEXT_NODE) {
        if (cursor.data !== item.data) cursor.data = item.data;
      } else {
        for (const name of cursor.getAttributeNames())
          if (!item.hasAttribute(name)) cursor.removeAttribute(name);
        for (const attr of item.attributes)
          if (cursor.getAttribute(attr.name) !== attr.value) cursor.setAttribute(attr.name, attr.value);
        patch(cursor, item);
      }
      cursor = cursor.nextSibling;
    }
    while (cursor) {
      const next = cursor.nextSibling;
      cursor.remove();
      cursor = next;
    }
  }

  function render(name, index) {
    template.innerHTML = read();
    // Assets are relative to the guide build, not to the page showing it.
    if (!page) for (const image of template.content.querySelectorAll("img[src]")) {
      image.setAttribute("src", new URL(image.getAttribute("src"), base).href);
    }
    patch(root, template.content);
    schedule();
    if (name === "submit" && app !== "board") {
      const field = root.querySelector('[data-bind="task-draft"]');
      if (field) { field.value = ""; field.focus(); }
    }
    if (app === "pad") {
      setTitle(root.firstElementChild.dataset.title);
      if ((name === "menu" && index === 1) || name === "loaded") {
        const field = root.querySelector("textarea");
        const note = read(1);
        if (field.value !== note) field.value = note;
      }
    } else if (app === "board") {
      const draft = root.querySelector('[data-bind="draft"]');
      if (name === "submit" && draft) draft.value = "";
      if (name === "new") draft?.focus();
      if (name === "arrow") root.querySelector("[data-focus]")?.focus({ preventScroll: true });
    } else if (app === "swatches") {
      const model = root.querySelector('[data-testid="preview"]');
      if (live) {
        let panel = shell.querySelector(":scope > aside");
        if (model) {
          if (!panel) {
            panel = document.createElement("aside");
            panel.innerHTML = '<header>Preview<button aria-label="Close Preview">×</button></header><div></div>';
            panel.querySelector("button").onclick = () => send("closed");
            shell.append(panel);
            tell("extra", 294);
          }
          panel.lastChild.textContent = model.textContent;
          panel.lastChild.style.background = getComputedStyle(root.querySelector('[aria-checked="true"]')).backgroundColor;
        } else if (panel) {
          panel.remove();
          tell("extra", 0);
        }
        return;
      }
      if (!model) {
        const old = preview;
        preview = undefined;
        old?.close();
        return;
      }
      if (!preview || preview.closed) {
        preview = window.open("", "_blank", "popup,width=240,height=240");
        if (!preview) return send("closed");
        const child = preview;
        child.addEventListener("pagehide", () => {
          if (preview === child) {
            preview = undefined;
            send("closed");
          }
        });
        const doc = child.document;
        doc.title = "Preview";
        doc.body.style.cssText = "margin:0;display:grid;place-items:center;min-height:100vh;color:white;font:14px system-ui";
        doc.body.dataset.testid = "preview";
        doc.body.textContent = model.textContent;
      }
      const swatch = root.querySelector('[aria-checked="true"]');
      preview.document.body.style.backgroundColor = getComputedStyle(swatch).backgroundColor;
    }
  }

  const types = [{ description: "Note", accept: { "text/plain": [".txt", ".md"] } }];
  async function chooseFile() {
    if (window.showOpenFilePicker) {
      const [handle] = await showOpenFilePicker({ types });
      return handle.getFile();
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,.md";
    return new Promise(resolve => {
      input.onchange = () => resolve(input.files[0]);
      input.oncancel = () => resolve(null);
      input.click();
    });
  }

  async function dialog(save, ticket) {
    if (live) {
      if (save) savedNote = read(1);
      send(save ? "saved" : "loaded", ticket, savedNote);
      return;
    }
    try {
      if (save) {
        const note = read(1);
        const handle = await showSaveFilePicker({ suggestedName: "note.txt", types });
        if (guest.guide_ticket() !== ticket || closed) return;
        const writer = await handle.createWritable();
        try {
          await writer.write(note);
          await writer.close();
        } catch (error) {
          await writer.abort().catch(() => {});
          throw error;
        }
        send("saved", ticket);
      } else {
        const file = await chooseFile();
        if (!file) return send("cancel", ticket);
        if (file.size > 1048576) throw new RangeError("Note exceeds 1 MiB");
        const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
        send("loaded", ticket, text);
      }
    } catch (error) {
      send(error.name === "AbortError" ? "cancel" : "failed", ticket);
    }
  }

  // Rejection sampling gives each face equal probability. One host call
  // supplies the common batch of 50 rolls.
  function roll(n) {
    const buffer = new Uint8Array(n === 1 ? 1 : 64);
    while (n > 0) {
      crypto.getRandomValues(buffer);
      for (const sample of buffer) {
        if (sample >= 252) continue;
        send("face", 1 + sample % 6);
        if (--n === 0) break;
      }
    }
  }

  function send(name, index = 0, text = "", ticket = 0) {
    if (closed) return;
    const data = new Uint8Array(guest.memory.buffer, guest.guide_input(), 1048608);
    const n = encoder.encodeInto(name, data).written;
    const encoded = encoder.encodeInto(text, data.subarray(n, n + 1048576));
    if (encoded.read !== text.length) throw new RangeError("Input exceeds 1 MiB");
    const code = guest.guide_action(n, encoded.written, index, ticket);
    if (code < 0) throw new Error("Guide event failed " + code);
    if (!code) return;
    if (code === 2 || code === 3) return void dialog(code === 3, guest.guide_ticket());
    if (code === 5) {
      closed = true;
      guest.close_guide();
      root.replaceChildren();
      if (live) {
        root.textContent = "The window closed.";
        tell("closed", 0);
      } else if (page) window.close();
      return;
    }
    if (code === 6 || code === 7) return roll(code === 6 ? 1 : 50);
    render(name, index);
    if (code === 4) {
      if (!navigator.clipboard) send("copy-failed");
      else navigator.clipboard.writeText(read(1)).catch(() => send("copy-failed"));
    }
    if (code === 8 || code === 9) {
      job?.terminate();
      job = undefined;
      if (code === 8) {
        const id = guest.guide_ticket();
        job = new Worker(new URL("primes.mjs", base), { type: "module" });
        job.onmessage = ({ data }) => send(data.name, data.value, "", id);
        job.onerror = () => send("cancel");
        job.postMessage(module);
      }
    }
  }

  if (guest.open_guide(apps.indexOf(app)) !== 0) throw new Error("Unknown guide app");
  setTitle(app === "hello" ? "Counter" : app[0].toUpperCase() + app.slice(1));
  render();
  tell("ready", 0);
  root.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const index = Number(button.dataset.index || 0);
    if (app === "pages" && button.dataset.action === "go" && page) {
      history.pushState(null, "", index === 1 ? "#/about" : "#/");
    }
    send(button.dataset.action, index);
  });
  function input({ target, isComposing }) {
    if (!isComposing && target.dataset.bind) {
      try {
        send(target.dataset.bind, 0, target.value);
        target.setCustomValidity("");
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        target.value = read(1);
        target.setCustomValidity(error.message);
        target.reportValidity();
      }
    }
  }
  root.addEventListener("keydown", e => {
    if (!e.isComposing && e.key === "Enter" && e.target.dataset.bind === "task-draft") send("submit");
  });
  if (app === "pages") {
    // Inline, the example keeps its route to itself instead of the page's address.
    const locate = () => send("locate", 0, page ? location.hash.slice(1) : "");
    if (page) listen(window, "hashchange", locate);
    locate();
  }
  root.addEventListener("input", input);
  root.addEventListener("compositionend", input);
  if (app === "pad") {
    send("dark", Number(dark.matches));
    listen(dark, "change", event => send("dark", Number(event.matches)));
    if (page) listen(window, "beforeunload", e => {
      if (!closed && title === "Pad (edited)") {
        e.preventDefault();
        e.returnValue = "";
      }
    });
    listen(page ? document : shell, "keydown", event => {
      if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      const item = (event.shiftKey ? { s: 3, c: 4 } : { n: 1, o: 2 })[key];
      if (item) {
        event.preventDefault();
        send("menu", item);
      }
    });
  }
  function unmount() {
    if (closed) return;
    closed = true;
    preview?.close();
    job?.terminate();
    clearInterval(timer);
    for (const [target, kind, handler] of listeners) target.removeEventListener(kind, handler);
    guest.close_guide();
  }
  if (page) listen(window, "pagehide", ({ persisted }) => { if (!persisted) unmount(); });

  if (app === "board") {
    let drag;
    root.addEventListener("pointerdown", event => {
      const card = event.target.closest("[data-card]");
      if (!card || event.button || drag) return;
      const rect = card.parentElement.getBoundingClientRect();
      drag = {
        pointer: event.pointerId, x: event.clientX, y: event.clientY,
        left: rect.left, top: rect.top, width: root.querySelector(".lanes").clientWidth,
      };
      root.style.setProperty("--drag-width", rect.width + "px");
      root.setPointerCapture(event.pointerId);
      card.focus({ preventScroll: true });
      send("grab", Number(card.dataset.card));
      move(event);
      event.preventDefault();
    });
    function move(event) {
      if (drag?.pointer !== event.pointerId) return;
      const x = event.clientX - drag.x;
      const y = event.clientY - drag.y;
      root.style.setProperty("--drag-x", drag.left + x + "px");
      root.style.setProperty("--drag-y", drag.top + y + "px");
      if (guest.guide_aim(x, y, drag.width) === 1) render("move");
    }
    root.addEventListener("pointermove", move);
    for (const kind of ["pointerup", "pointercancel", "lostpointercapture"]) {
      root.addEventListener(kind, event => {
        if (drag?.pointer !== event.pointerId) return;
        if (kind === "pointerup") move(event);
        drag = null;
        send(kind === "pointerup" ? "drop" : "lost");
      });
    }
    root.addEventListener("keydown", event => {
      if (event.isComposing) return;
      const key = event.key;
      if (event.target.dataset.card && ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(key))
        send("arrow", Number(event.target.dataset.card), key);
      else if (event.target.dataset.bind === "draft" && key === "Enter") send("submit");
      else if (event.target.dataset.bind === "draft" && key === "Escape") send("left");
      else if (key === "z" && (event.ctrlKey || event.metaKey) && !event.target.matches("input")) send("undo");
      else return;
      event.preventDefault();
    });
    root.addEventListener("focusout", event => {
      if (event.target.dataset.bind === "draft") queueMicrotask(() => {
        if (event.target.isConnected && root.getRootNode().activeElement !== event.target) send("left");
      });
    });
  }
  return unmount;
}
