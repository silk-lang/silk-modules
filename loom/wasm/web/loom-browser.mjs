const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {ignoreBOM: true});
const events = [
  'click', 'dblclick', 'contextmenu', 'input', 'change', 'submit', 'focusin', 'focusout',
  'keydown', 'keyup', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel',
  'dragstart', 'dragover', 'dragleave', 'dragend', 'drop', 'cancel', 'close',
];

function outside(dialog, event) {
  const rect = dialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX >= rect.right ||
    event.clientY < rect.top || event.clientY >= rect.bottom;
}

function wrapTab(dialog, event) {
  const stops = Array.from(dialog.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex], [contenteditable]'))
    .filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert]') &&
      node.getClientRects().length && node.checkVisibility?.() !== false && getComputedStyle(node).visibility === 'visible')
    .sort((left, right) => (left.tabIndex || Infinity) - (right.tabIndex || Infinity));
  const first = stops[0], last = stops.at(-1);
  if (document.activeElement === dialog || document.activeElement === document.body ||
      document.activeElement === (event.shiftKey ? first : last) || !stops.length) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

export async function start(wasm) {
  const controls = new AbortController();
  const options = {signal: controls.signal, capture: true, passive: false};
  const focusReturn = new WeakMap();
  const channels = new Map();
  let guest, current, publication, backdropPress, frame = null;
  const bytes = (ptr, length) => new Uint8Array(guest.memory.buffer, ptr >>> 0, length >>> 0);
  const text = (ptr, length) => decoder.decode(bytes(ptr, length));
  const find = selector => document.querySelector(selector);

  function read(op, key, name) {
    const target = current?.target;
    switch (op) {
      case 'kind': return current?.kind;
      case 'id': return current?.kind === 'message' ? current.event.target.name : target?.id;
      case 'closest': return target?.closest(`[${CSS.escape(key)}]`)?.getAttribute(key);
      case 'input': return current?.kind === 'message' ? current.event.data : target?.value;
      case 'key': return current?.event?.key;
      case 'code': return current?.event?.code;
      case 'fileName': return current?.file?.name;
      case 'attr': return find(key)?.getAttribute(name);
      case 'value': return find(key)?.value;
      case 'query': return new URL(location.href).searchParams.get(key);
      case 'hash': return location.hash;
      case 'baseUrl': return location.origin + location.pathname;
      case 'randomId': return Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
      case 'storage': return localStorage.getItem(key);
    }
  }

  function number(field, selector) {
    const event = current?.event;
    switch (field) {
      case 'exists': return !!find(selector);
      case 'matches': return !!current?.target?.closest(selector);
      case 'width': case 'height': case 'left': case 'top':
        return (selector ? find(selector)?.getBoundingClientRect() : current?.rect)?.[field];
      case 'x': return event?.clientX - current.rect.left;
      case 'y': return event?.clientY - current.rect.top;
      case 'editable': return current?.target?.isContentEditable || current?.target?.matches('input, textarea, select');
      case 'checked': return current?.target?.checked;
      case 'time': return current?.time;
      case 'now': return performance.now();
      case 'timestamp': return Date.now();
      case 'pixelRatio': return devicePixelRatio;
      case 'prefersReducedMotion': return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
      case 'storageAvailable': return localStorage.length >= 0;
      case 'storageSize': return encoder.encode(localStorage.getItem(selector) ?? '').length;
      case 'fileSize': return current?.file?.bytes?.length;
      case 'ctrlKey': case 'shiftKey': case 'altKey': case 'metaKey': case 'repeat':
      case 'button': case 'buttons': case 'clientX': case 'clientY': case 'deltaX': case 'deltaY':
        return event?.[field];
    }
  }

  function write(op, key, name, data) {
    if (op === 'download') {
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(new Blob([data], {type: name}));
      anchor.download = key;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 0);
      return true;
    }
    const value = decoder.decode(data);
    if (op === 'channelOpen') {
      if (channels.has(key)) return true;
      const channel = new BroadcastChannel(key);
      channel.onmessage = event => {
        if (typeof event.data === 'string') dispatch('message', null, event);
      };
      channels.set(key, channel);
      return true;
    }
    if (op === 'channelClose') {
      channels.get(key)?.close();
      return channels.delete(key);
    }
    if (op === 'channelPost') {
      if (!channels.has(key)) return false;
      channels.get(key).postMessage(value);
      return true;
    }
    if (op === 'clipboardWrite') {
      if (!navigator.clipboard?.writeText) return false;
      navigator.clipboard.writeText(value).then(
        () => dispatch('clipboard', null, null),
        () => dispatch('clipboarderror', null, null),
      );
      return true;
    }
    if (op === 'storage') {
      localStorage.setItem(key, value);
      return true;
    }
    if (op === 'removeStorage') {
      localStorage.removeItem(key);
      return true;
    }
    const node = find(key);
    if (!node) return false;
    switch (op) {
      case 'publishAgent':
        if (current || publication || !name || name in window) return false;
        publication = {root: node, name};
        break;
      case 'text': node.textContent = value; break;
      case 'value': node.value = value; break;
      case 'checked':
        if (!node.matches('input[type=checkbox],input[type=radio]')) return false;
        node.checked = value === '1';
        break;
      case 'attr': node.setAttribute(name, value); break;
      case 'removeAttr': node.removeAttribute(name); break;
      case 'style': node.style.setProperty(name, value); break;
      case 'html': node.innerHTML = value; break;
      case 'append': {
        const child = find(name);
        if (!child) return false;
        if (child.parentNode === node) return true;
        if (node.moveBefore) node.moveBefore(child, null);
        else node.append(child);
        break;
      }
      case 'focus': node.focus(); break;
      case 'scrollIntoView': node.scrollIntoView({block: 'nearest', inline: 'nearest'}); break;
      case 'showModal':
        if (!node.open) {
          focusReturn.set(node, document.activeElement);
          node.showModal();
        }
        break;
      case 'close': node.close(); break;
      case 'chooseFile':
        if (node.type !== 'file') return false;
        node.value = '';
        node.click();
        break;
      default: return false;
    }
    return true;
  }

  const env = Object.assign(Object.create(Math), {
    fabs: Math.abs, logf: Math.log, fmod: (left, right) => left % right,
    loom_read(op, opLen, key, keyLen, name, nameLen, dst, capacity) {
      try {
        const value = read(text(op, opLen), text(key, keyLen), text(name, nameLen));
        if (value == null) return -1;
        const result = encoder.encodeInto(String(value), bytes(dst, capacity));
        return result.read === String(value).length ? result.written : -1;
      } catch { return -1; }
    },
    loom_write(op, opLen, key, keyLen, name, nameLen, data, size) {
      try { return write(text(op, opLen), text(key, keyLen), text(name, nameLen), bytes(data, size)); }
      catch { return false; }
    },
    loom_number(field, length, selector, size) {
      try { return Number(number(text(field, length), text(selector, size))) || 0; }
      catch { return 0; }
    },
    loom_file(dst, capacity) {
      if (current?.file?.bytes?.length !== capacity) return false;
      bytes(dst, capacity).set(current.file.bytes);
      return true;
    },
    loom_rgba(selector, length, width, height, data, size) {
      if (width <= 0 || height <= 0 || width * height * 4 !== size) return false;
      try {
        const canvas = find(text(selector, length));
        const context = canvas?.getContext('2d');
        if (!context) return false;
        const pixels = new Uint8ClampedArray(guest.memory.buffer, data >>> 0, size);
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        context.putImageData(new ImageData(pixels, width, height), 0, 0);
        return true;
      } catch { return false; }
    },
    loom_frame() {
      if (controls.signal.aborted) return false;
      if (frame === null) frame = requestAnimationFrame(time => {
        frame = null;
        dispatch('frame', null, null, time);
      });
      return true;
    },
  });

  function dispatch(kind, target, event, time = performance.now(), file = null) {
    if (current || controls.signal.aborted) return false;
    const rect = target?.getBoundingClientRect() ?? {left: 0, top: 0, width: innerWidth, height: innerHeight};
    current = {kind, target, event, rect, time, file};
    try { return !!call('loom_event'); }
    finally { current = null; }
  }

  async function files(target, list) {
    const dialog = target?.closest('dialog');
    for (const file of Array.from(list)) {
      const data = await file.arrayBuffer().catch(() => null);
      if (controls.signal.aborted || (target && !target.isConnected) || (dialog && !dialog.open)) return;
      const bytes = data && new Uint8Array(data);
      dispatch(bytes ? 'file' : 'fileerror', target, null, performance.now(), {name: file.name, bytes});
    }
  }

  function handle(event) {
    if (current) return;
    const target = event.target instanceof Element ? event.target : null;
    let kind = event.type;
    if ((kind === 'keydown' || kind === 'keyup') && (event.isComposing || event.keyCode === 229)) return;
    if (kind === 'pointerdown') {
      backdropPress = event.isPrimary && event.button === 0 && target?.matches('dialog:modal') && outside(target, event)
        ? {target, pointerId: event.pointerId} : null;
      if (backdropPress) event.preventDefault();
    }
    if (kind === 'pointercancel') backdropPress = null;
    if (kind === 'click') {
      if (backdropPress && target === backdropPress.target && (event.pointerId == null || event.pointerId === backdropPress.pointerId) &&
          target.matches(':modal') && outside(target, event) &&
          !target.matches('[closedby="none" i], [closedby="closerequest" i]')) kind = 'backdrop';
      backdropPress = null;
    }
    const handled = dispatch(kind, target, event);
    if (handled) {
      event.preventDefault();
      if (kind === 'pointerdown' && target?.isConnected && event.isTrusted) {
        target.setPointerCapture(event.pointerId);
      }
    }
    if (kind === 'keydown' && event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.defaultPrevented) {
      const modal = target === document.body ? document.querySelector('dialog:modal') : target?.closest('dialog:modal');
      if (modal) wrapTab(modal, event);
    }
    if (kind === 'backdrop' && !event.defaultPrevented && target.open) {
      if (target.requestClose) target.requestClose();
      else if (target.dispatchEvent(new Event('cancel', {cancelable: true}))) target.close();
    }
    if (kind === 'close' && !target?.open) {
      const previous = focusReturn.get(target);
      focusReturn.delete(target);
      if (previous?.isConnected && document.activeElement === document.body) previous.focus();
    }
    if (kind === 'change' && target?.type === 'file') void files(target, target.files);
    if ((kind === 'dragover' || kind === 'drop') && event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      if (kind === 'drop') void files(target, event.dataTransfer.files);
    }
  }

  if (typeof wasm === 'string' || wasm instanceof URL) {
    const response = await fetch(wasm);
    if (!response.ok) throw new Error(`Loom guest: ${response.status} ${response.statusText}`);
    wasm = await response.arrayBuffer();
  }
  const module = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm);
  let gpu;
  if (WebAssembly.Module.imports(module).some(entry => entry.module === 'env' && /^(wgpu|webgpu_)/.test(entry.name))) {
    const {WebGPUHost} = await import('./gpu/browser/host.mjs');
    gpu = new WebGPUHost({gpu: navigator.gpu ?? {requestAdapter: async () => null}, onWake: env.loom_frame});
    Object.assign(env, gpu.imports);
  }
  const instance = await WebAssembly.instantiate(module, {env});
  guest = instance.exports;
  gpu?.attach(instance);
  const call = name => gpu ? gpu.call(name) : guest[name]();
  if (!guest.memory || typeof guest.loom_start !== 'function' || typeof guest.loom_event !== 'function') {
    throw new TypeError('Loom guest must export memory, loom_start and loom_event');
  }
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) dispatch('resize', entry.target);
  });
  function close() {
    controls.abort();
    observer.disconnect();
    for (const channel of channels.values()) channel.close();
    channels.clear();
    if (publication?.api && window[publication.name] === publication.api) delete window[publication.name];
    if (frame !== null) cancelAnimationFrame(frame);
  }
  try {
    call('loom_start');
    for (const kind of events) document.addEventListener(kind, handle, options);
    window.addEventListener('resize', handle, options);
    for (const canvas of document.querySelectorAll('canvas')) observer.observe(canvas);
    if (publication) {
      const {createLoomAgent} = await import('./agent.mjs');
      const {snapshot, query, act} = createLoomAgent({root: publication.root});
      publication.api = Object.freeze({snapshot, query, act});
      Object.defineProperty(window, publication.name, {value: publication.api, configurable: true});
    }
    return {close};
  } catch (error) {
    close();
    throw error;
  }
}

const script = Array.from(document.querySelectorAll('script[data-wasm]')).find(node => node.src === import.meta.url);
if (script) {
  try { await start(script.dataset.wasm); }
  catch (error) {
    const alert = script.dataset.error && document.querySelector(script.dataset.error);
    if (!alert) throw error;
    alert.hidden = false;
    console.error(error);
  }
}
