// ui-js-web for Silk. Browser JS owns callbacks, text metrics and canvas objects.
// The Wasm tree owns layout, clipping geometry, focus and pointer defaults.
import { createEditing } from './editing.mjs';
import { createHTML } from './html.mjs';
import { createFormSupport } from './forms.mjs';
import { Calls, OP, ATTRIBUTES, roleOf } from './wire.mjs';
import { readbackContext } from './webgpu.mjs';
import { cssHost, declarations } from './style.mjs';

const PROPERTIES = ["color","background-color","font-size","font-weight","font-family","opacity","border-color","border-radius"];
const NONE = 0xffffffff;
const decoder = new TextDecoder();
const defaultWidth = () => globalThis.innerWidth || 1024;
const defaultHeight = () => globalThis.innerHeight || 768;
export const unsupported = () => typeof WebAssembly === 'undefined' ? 'WebAssembly is required' : null;

export class JsHost {
  calls = new Calls();
  nodes = new Map();
  slots = new Map();
  families = new Map();
  keyframes = new Map();
  pendingFrames = [];
  unknownRoles = [];
  ids = [0];
  free = [];
  boxes = [];
  revision = 0;
  records = new Map();
  pending = 0;
  hover = NONE;
  focus = NONE;
  listening = new AbortController();
  width = defaultWidth();
  height = defaultHeight();

  constructor({canvas, width, height, paint, auto = !!canvas, gpuReadback = false} = {}) {
    this.gpuReadback = gpuReadback;
    this.canvas = canvas;
    this.ctx = canvas?.getContext('2d');
    this.paint = paint;
    this.auto = auto;
    this.width = width ?? this.width;
    this.height = height ?? this.height;
    const calls = this.calls;
    const write = (op, id) => {
      calls.op(op, id === NONE ? NONE : this.slot(id));
      this.touch();
    };
    const icons = new Map();
    this.ui = {
      nodeObjects:true,
      createFormSupport, createHTML, createEditing,
      create: (id, kind, node) => {
        if (this.slots.has(id)) throw new TypeError('Node already exists');
        const slot = this.free.pop() ?? this.ids.length;
        if (slot >= 4096) throw new RangeError('UI node capacity exceeded');
        this.slots.set(id, slot);
        this.ids[slot] = id;
        this.nodes.set(id, {id, node, kind, text:'', rules:[], attrs:{}, parent:null, children:new Set()});
        write(OP.create, id);
        calls.u32(kind);
        if (node?.localName) this.ui.attribute(id,'element',node.localName);
      },
      append: (id, child) => {
        this.attach(id, child);
        write(OP.append, id);
        calls.u32(this.slot(child));
      },
      insertBefore: (id, child, before) => {
        this.attach(id, child);
        write(OP.insertBefore, id);
        calls.u32(this.slot(child));
        calls.u32(this.slot(before));
      },
      root: id => { this.root = id; write(OP.root, id); },
      setText: (id, value) => { write(OP.setText, id); calls.text(value); },
      listen: (id, bits) => { write(OP.listen, id); calls.u32(bits); },
      listenPassive: (id, bits) => { write(OP.listenPassive, id); calls.u32(bits); },
      style: (id, value, state = 0) => {
        const record = this.nodes.get(id);
        if (!record.node) {
          // npm Look.set sends a delta, whereas the embedded core sends
          // an entire declaration block on each update.
          if (this.families.size) value = value.replace(/(^|;)font-family:(\d+)(?=;|$)/g,
            (raw,prefix,key) => this.families.has(+key) ? prefix+'font-family:'+this.families.get(+key) : raw);
          const props = (record.deltas ??= [])[state] ??= Object.create(null);
          Object.assign(props,declarations(value));
          value = Object.entries(props).map(([name,value]) => name+':'+value+';').join('');
        }
        write(OP.style, id);
        calls.u32(state);
        calls.text(value);
      },
      clearStyle: (id, state = 0) => {
        const history = this.nodes.get(id).deltas;
        if (history) history[state] = null;
        write(OP.clearStyle, id);
        calls.u32(state);
      },
      keyframe: (offset, css) => {
        calls.byte(OP.keyframe);
        calls.f64(offset);
        calls.text(css);
        this.touch();
      },
      keyframes: name => {
        calls.byte(OP.keyframes);
        calls.text(name);
        this.touch();
      },
      styleSheet: (action,id,bytes) => this.styleSheet(action,id,bytes),
      attribute: (id, name, value) => {
        name = String(name);
        const known = name === 'role' || /^(?:aria|data)-[a-z0-9_.:-]+$/.test(name);
        if (!known && !ATTRIBUTES.has(name) && name !== 'style' && name !== 'src' && name !== 'viewBox' && name !== 'valueRange' && !name.startsWith('-silk-')) throw new TypeError('Unknown attribute ' + name);
        const attrs = this.nodes.get(id).attrs;
        if (value == null) delete attrs[name];
        else attrs[name] = value;
        write(OP.attribute, id);
        calls.text(name);
        calls.value(value);
        return known ? true : undefined;
      },
      focus: id => write(OP.focus, id || NONE),
      blur: () => write(OP.focus, NONE),
      capture: id => write(OP.capture, id || NONE),
      remove: id => { this.detach(id); write(OP.remove, id); },
      destroy: id => { this.detach(id); write(OP.destroy, id); this.forget(id); },
      scrollTo: (id, x, y) => { write(OP.scrollTo, id); calls.f64(x); calls.f64(y); },
      select: (id, anchor, focus) => {
        const node = this.nodes.get(id).node;
        if (node) {
          node._selectionStart = Math.min(anchor,focus);
          node._selectionEnd = Math.max(anchor,focus);
        }
      },
      restyle: () => {
        const node = this.nodes.get(this.root)?.node;
        this.setCSS(node?._sheets.filter(s => !s.disabled && s._compiled === undefined).map(s => s._text).join('\n') || '');
      },
      fontFamily: (id, families) => this.families.set(id, String(families)),
      defineIcon: (id, markup) => {
        const xml = String(markup);
        const svg = /<svg\s[^>]*xmlns=/.test(xml) ? xml : xml.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg"');
        icons.set(id,'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
      },
      release: id => icons.delete(id),
      source: (id, key) => {
        if (key && !icons.has(key)) throw new RangeError('Undefined SVG icon');
        this.loadImage({nodeId:id}, key ? icons.get(key) : '');
      },
      imageSource: (node, src) => this.loadImage(node, src),
      imageDecode: node => this.nodes.get(node.nodeId).image.decode(),
      canvasContext: (node, type, options) => this.context(node, type, options),
      canvasUrl: node => this.surface(node).toDataURL(),
      canvasBlob: (node, fn) => this.surface(node).toBlob(fn),
      canvas2dLoad: () => ({context:(node,options) => this.context(node,'2d',options)}),
      gpuLoad: () => globalThis.navigator?.gpu ? {context: node => this.context(node, 'webgpu')} : null,
      pageGlobals: () => {
        if (this.page) return this.page;
        const page = { __ui:this.ui, __silkUI:this.native, console, performance, localStorage, sessionStorage };
        for (const key of ['setTimeout','setInterval','clearTimeout','clearInterval','queueMicrotask','requestAnimationFrame',
          'cancelAnimationFrame','atob','btoa','fetch','matchMedia','structuredClone','reportError']) {
          if (globalThis[key]) page[key] = globalThis[key].bind(globalThis);
        }
        for (const key of ['Promise','Intl','Symbol','URL','URLSearchParams','Map','Set','Array','Object','RegExp','String','Number','BigInt','Uint8Array',
          'Blob','File','FormData','TextEncoder','TextDecoder','Request','Response','Headers','AbortController',
          'AbortSignal','ReadableStream','WritableStream','TransformStream','MessageChannel','MessagePort',
          'WebSocket','Worker','WebAssembly','EventTarget','Event','CustomEvent','DOMException','Error','JSON','crypto','indexedDB','devicePixelRatio']) {
          page[key] = globalThis[key];
        }
        page.globalThis = page;
        page.navigator = {language:navigator.language,languages:navigator.languages,userAgent:navigator.userAgent,
          clipboard:navigator.clipboard, hardwareConcurrency:navigator.hardwareConcurrency, gpu:navigator.gpu};
        this.page = page;
        return page;
      },
      log: (level, value) => (level >= 3 ? console.error : level === 2 ? console.warn : console.log)(value),
      now: () => performance.now(),
      memoryUsage: () => this.guest?.memory.buffer.byteLength ?? 0,
    };
    const read = (ptr, length) => decoder.decode(new Uint8Array(this.guest.memory.buffer, ptr, length));
    // The guest's C allocator: css_layout lists allocate. Size-binned free
    // lists over a top that grows linear memory.
    const live = new Map(), bins = new Map();
    let top = -1;
    const malloc = (size, alignment = 16) => {
      const memory = this.guest.memory;
      if (top < 0) top = memory.buffer.byteLength;
      size = Math.max(16, Math.ceil((size >>> 0) / 16) * 16);
      const list = alignment === 16 && bins.get(size);
      if (list?.length) { const ptr = list.pop(); live.set(ptr, size); return ptr; }
      const ptr = Math.ceil(top / alignment) * alignment, end = ptr + size;
      if (end > 0x7fffffff) return 0;
      const extra = end - memory.buffer.byteLength;
      if (extra > 0) { try { memory.grow(Math.ceil(extra / 65536)); } catch { return 0; } }
      top = end;
      live.set(ptr, size);
      return ptr;
    };
    const free = ptr => {
      const size = ptr && live.get(ptr);
      if (!size) return;
      live.delete(ptr);
      if (ptr + size === top) top = ptr;
      else { let list = bins.get(size); if (!list) bins.set(size, list = []); list.push(ptr); }
    };
    const heap = {
      malloc: size => malloc(size), free,
      calloc: (n, size) => {
        const bytes = (n >>> 0) * (size >>> 0);
        if (bytes > 0x7fffffff) return 0;
        const ptr = malloc(bytes);
        if (ptr) new Uint8Array(this.guest.memory.buffer, ptr, bytes).fill(0);
        return ptr;
      },
      realloc: (ptr, size) => {
        if (!ptr) return malloc(size);
        if (!size) { free(ptr); return 0; }
        const old = live.get(ptr) ?? 0;
        if (old >= (size >>> 0)) return ptr;
        const next = malloc(size);
        if (next) { new Uint8Array(this.guest.memory.buffer).copyWithin(next, ptr, ptr + old); free(ptr); }
        return next;
      },
      posix_memalign: (slot, align, size) => {
        if (align < 4 || (align & (align - 1))) return 22;
        const ptr = malloc(size, Math.max(align, 16));
        if (!ptr) return 12;
        new DataView(this.guest.memory.buffer).setUint32(slot, ptr, true);
        return 0;
      },
    };
    this.imports = {
      floor:Math.floor,
      ...heap, sqrt:Math.sqrt, cbrt:Math.cbrt, sin:Math.sin, cos:Math.cos, atan2:Math.atan2, pow:Math.pow,
      silkui_take: (ptr, length) => {
        if (length !== calls.length) return 0;
        new Uint8Array(this.guest.memory.buffer, ptr, length).set(calls.bytes.subarray(0, length));
        calls.length = 0;
        return length;
      },
      silkui_role: (ptr, len) => {
        const value = read(ptr, len);
        const role = roleOf(value, -1);
        if (role < 0 && len) this.unknownRoles.push(value);
        return role < 0 ? 0 : role;
      },
      silkui_keyframe: (offset, ptr, len) => {
        this.pendingFrames.push({offset, declarations: declarations(read(ptr, len))});
      },
      silkui_keyframes: (ptr, len) => {
        this.keyframes.set(read(ptr, len), this.pendingFrames);
        this.pendingFrames = [];
      },
      silkui_surface: (slot, surface, width, height, opaque) => {
        const record = this.records.get(slot);
        if (record) record.surfaceInfo = {surface:surface >>> 0, width:width >>> 0, height:height >>> 0, opaque:!!opaque};
      },
      silkui_text: (slot, ptr, len) => {
        const record = this.records.get(slot);
        if (!record) return 0;
        record.text = read(ptr, len);
        return 0;
      },
      silkui_property: (slot, key, ptr, len) => {
        const record = this.records.get(slot);
        const rules = record.resolved ??= {};
        if (len) rules[PROPERTIES[key]] = read(ptr,len);
        else delete rules[PROPERTIES[key]];
      },
      silkui_measure: (slot, size) => {
        const record = this.records.get(slot);
        if (!this.ctx) return record.text.length * size / 2;
        this.ctx.font = size + 'px sans-serif';
        return this.ctx.measureText(record.text).width;
      },
      // Canvas paint draws one line, so text keeps its unwrapped size.
      silkui_min_content: (slot, size) => this.imports.silkui_measure(slot, size),
      silkui_lines: () => 1,
      // Text laid out by the guest (its text_layout export, off here): the
      // canvas measures runs; metrics are left to the guest's estimates.
      silkui_advance: (key, size, ptr, len) => {
        const text = read(ptr, len);
        if (!this.ctx) return text.length * size / 2;
        this.ctx.font = size + 'px sans-serif';
        return this.ctx.measureText(text).width;
      },
      silkui_face: () => 0,
      silkui_link: () => {},
      silkui_run: () => {},
      silkui_style: (slot, state, ptr, len) => {
        const record = this.records.get(slot);
        if (record) record.rules[state] = declarations(read(ptr, len));
      },
      silkui_draw: (slot, kind, parent, states, ...rect) => {
        const record = this.records.get(slot);
        const ancestor = this.records.get(parent);
        record.rect = this.boxes[record.id] = rect;
        record.parent = ancestor?.id;
        record.states = states;
        this.draw(record, ancestor);
      },
    };
    this.native = cssHost(this);
  }

  async load(wasm) {
    const source = typeof wasm === 'string' || wasm instanceof URL
      ? await (await fetch(wasm)).arrayBuffer() : wasm;
    const result = await WebAssembly.instantiate(source, {env:this.imports});
    this.guest = (result.instance || result).exports;
    globalThis.__ui = this.ui;
    globalThis.__silkUI = this.native;
    return this;
  }

  slot(id) {
    const slot = this.slots.get(id);
    if (!slot) throw new TypeError('Unknown UI node ' + id);
    return slot;
  }
  detach(id) {
    const record = this.nodes.get(id);
    this.nodes.get(record.parent)?.children.delete(id);
    record.parent = null;
  }
  attach(id, child) {
    this.detach(child);
    this.nodes.get(child).parent = id;
    this.nodes.get(id).children.add(child);
  }
  forget(id) {
    for (const child of this.nodes.get(id).children) this.forget(child);
    this.nodes.get(id).gpu?.unconfigure();
    this.free.push(this.slot(id));
    this.slots.delete(id);
    this.nodes.delete(id);
  }

  styleSheet(action,id,data) {
    if (![0,1,2,3].includes(action) || (action && !(id > 0 && id < 0x80000000))) throw new TypeError('Invalid stylesheet operation');
    let encoded = '';
    if (action !== 3) {
      let bytes;
      if (typeof data === 'string') {
        encoded = data;
        bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      } else {
        bytes = new Uint8Array(data);
      }
      if (!bytes.length || bytes.length > 1048576) throw new RangeError('Invalid stylesheet size');
      const guest = this.guest;
      new Uint8Array(guest.memory.buffer,guest.stylesheet(0),bytes.length).set(bytes);
      // Sheets from the original Silk compiler (SILKCSS) convert to VCS1
      // inside the guest, once, before validation and installation.
      const head = String.fromCharCode(...bytes.subarray(0,7));
      if (head === 'SILKCSS' || head === 'SILKSHT') {
        const length = guest.legacy_stylesheet(bytes.length);
        if (!length) throw new SyntaxError('Invalid Silk stylesheet');
        bytes = new Uint8Array(guest.memory.buffer,guest.stylesheet(0),length).slice();
        encoded = '';
      }
      if (!guest.stylesheet(bytes.length)) throw new SyntaxError('Invalid Silk stylesheet');
      if (!action) return;
      if (!encoded) {
        let binary = '';
        for (let offset=0;offset<bytes.length;offset+=8192) {
          binary += String.fromCharCode(...bytes.subarray(offset,offset+8192));
        }
        encoded = btoa(binary);
      }
    }
    this.calls.op(OP.styleSheet,action);
    this.calls.u32(id);
    this.calls.text(encoded);
    this.touch();
  }

  setCSS(source) {
    this.calls.op(39,0);
    this.calls.text(source);
    this.touch();
  }

  touch() {
    this.revision++;
    if (this.auto && !this.pending) {
      this.pending = requestAnimationFrame(() => { this.pending = 0; this.frame(); });
    }
  }

  frame(width = this.width, height = this.height, notify = true) {
    this.width = width;
    this.height = height;
    if (this.ctx) {
      const ratio = globalThis.devicePixelRatio || 1;
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.ctx.setTransform(ratio,0,0,ratio,0,0);
      this.ctx.clearRect(0,0,width,height);
    }
    this.records.clear();
    for (const [id, slot] of this.slots) this.records.set(slot, this.nodes.get(id));
    this.boxes = [];
    this.unknownRoles.length = 0;
    const result = this.guest.frame(width, height, this.calls.length);
    if (result !== 0) throw new Error('Silk UI frame failed (' + result + ')');
    this.focusChange();
    if (notify) this.ui.observe?.();
    this.ui.takeError?.();
    return this.boxes;
  }

  draw(record, parent) {
    const {rect, rules, states, text, image, surface} = record;
    const [x,y,w,h] = rect;
    const style = {...rules[0]};
    for (let i=1;i<=4;i++) if (states & (1 << (i-1))) Object.assign(style, rules[i]);
    Object.assign(style, record.resolved);
    record.style = style;
    record.color = style.color || parent?.color || '#141419';
    record.opacity = (parent?.opacity ?? 1) * (style.opacity ?? 1);
    record.fontSize = parseFloat(style['font-size']) || parent?.fontSize || 16;
    record.fontFamily = record.family || style['font-family'] || parent?.fontFamily || 'sans-serif';
    record.align = style['text-align'] || parent?.align;
    record.fontWeight = style['font-weight'] || parent?.fontWeight || 'normal';
    record.clip = parent?.clip;
    if (parent && /hidden|scroll|auto|clip/.test(parent.style.overflow)) {
      let [l,t,w,h] = parent.rect;
      let r = l+w, b = t+h;
      if (record.clip) {
        l=Math.max(l,record.clip[0]); t=Math.max(t,record.clip[1]);
        r=Math.min(r,record.clip[2]); b=Math.min(b,record.clip[3]);
      }
      record.clip = [l,t,r,b];
    }
    this.paint?.(record);
    const ctx = this.ctx;
    if (!ctx || !w || !h || record.opacity === 0 || style.visibility === 'hidden') return;
    ctx.save();
    if (record.clip) {
      const [l,t,r,b] = record.clip;
      ctx.beginPath();
      ctx.rect(l,t,Math.max(0,r-l),Math.max(0,b-t));
      ctx.clip();
    }
    ctx.globalAlpha = record.opacity;
    const bg = style['background-color'] || style.background;
    const border = parseFloat(style['border-width'] || style.border);
    if (bg || border) {
      ctx.beginPath();
      const radius = Math.max(0,parseFloat(style['border-radius']) || 0);
      if (radius && ctx.roundRect) ctx.roundRect(x,y,w,h,radius);
      else ctx.rect(x,y,w,h);
      if (bg) { ctx.fillStyle = bg; ctx.fill(); }
      if (border) {
        ctx.strokeStyle = style['border-color'] || style.border?.split(' ').at(-1) || record.color;
        ctx.lineWidth = border;
        ctx.stroke();
      }
    }
    if (text || record.attrs.placeholder) {
      ctx.fillStyle = record.color;
      ctx.font = record.fontWeight + ' ' + record.fontSize + 'px ' + record.fontFamily;
      ctx.textBaseline = 'middle';
      ctx.textAlign = record.align || 'start';
      const center = record.align === 'center';
      ctx.fillText(text || record.attrs.placeholder, center ? x+w/2 : x, y+h/2);
    }
    if (surface || image?.naturalWidth) ctx.drawImage(surface || image,x,y,w,h);
    ctx.restore();
  }

  loadImage(node, src) {
    const record = this.nodes.get(node.nodeId);
    if (!src) { record.image = null; this.touch(); return; }
    const image = record.image = new Image();
    image.onload = image.onerror = event => {
      if (record.image !== image || !this.nodes.has(record.id)) return;
      node.naturalWidth = image.naturalWidth;
      node.naturalHeight = image.naturalHeight;
      this.ui.dispatch?.(event.type === 'load' ? 17 : 18, record.id, image.naturalWidth, image.naturalHeight);
      this.touch();
    };
    image.src = src;
  }

  surface(node) {
    const record = this.nodes.get(node.nodeId);
    if (!record.surface) {
      record.surface = document.createElement('canvas');
      record.surface.width = node.width;
      record.surface.height = node.height;
    }
    return record.surface;
  }

  context(node, type, options) {
    const page = this.surface(node);
    const record = this.nodes.get(node.nodeId);
    if (node._ctx) return type === record.contextType ? node._ctx : null;
    const announce = () => {
      this.calls.op(OP.surface, this.slot(node.nodeId));
      this.calls.u32(node.nodeId);
      this.calls.u32(page.width); this.calls.u32(page.height); this.calls.byte(0);
      this.touch();
    };
    const resized = () => { page.width = node.width; page.height = node.height; announce(); };
    record.contextType = type;
    if (type === 'webgpu' && this.gpuReadback) {
      record.gpu = readbackContext(this,record,node,page,resized);
      if (record.gpu) announce();
      return node._ctx = record.gpu;
    }
    const context = page.getContext(type, options);
    if (!context) return null;
    context._resized = resized;
    announce();
    const updates = new Set(['getCurrentTexture','fillRect','clearRect','strokeRect','fillText','strokeText','drawImage','putImageData','fill','stroke','reset']);
    const host = this;
    return node._ctx = new Proxy(context, {
      get(target,key) {
        if (key === 'canvas') return node;
        const val = target[key];
        if (typeof val !== 'function') return val;
        return (...args) => {
          if (updates.has(key)) host.touch();
          if (key === 'drawImage' && args[0]?.nodeId) {
            const source = host.nodes.get(args[0].nodeId);
            args[0] = source.surface || source.image;
          }
          return val.apply(target,args);
        };
      },
      set(target,key,value) { target[key] = value; return true; },
    });
  }

  dispatch(kind, slot, x, y, extra) {
    if (slot === NONE || slot === -1) return false;
    const id = this.ids[slot];
    if (this.nodes.get(id)?.node) return !!this.ui.dispatch?.(kind,id,x,y,extra);
    const e = extra || {};
    let flags = (e.shiftKey?1:0) | (e.ctrlKey?2:0) | (e.altKey?4:0) | (e.metaKey?8:0);
    if (kind === 7 || kind === 8) return !!this.ui.dispatch?.(kind,id,x,y,flags,+!!e.repeat,0,e.key,e.code);
    if (kind === 11) return !!this.ui.dispatch?.(kind,id,e.selectionStart,e.selectionEnd,flags,0,0,e.value,e.inputType,'','');
    if (kind === 6) return !!this.ui.dispatch?.(kind,id,x,y,flags,e.deltaX,e.deltaY);
    flags |= (e.pointerType === 'touch' ? 16 : e.pointerType === 'pen' ? 32 : 0) | 64 | ((e.pointerId || 1) << 8);
    return !!this.ui.dispatch?.(kind,id,x,y,flags,e.button || 0,e.detail || 1);
  }
  focusChange() {
    const next = this.guest.focused();
    if (next === this.focus) return;
    const last = this.focus;
    this.focus = next;
    this.dispatch(10,last,0,0,{related:this.ids[next]});
    this.dispatch(9,next,0,0,{related:this.ids[last]});
  }
  pointer(kind, x, y, extra = {}) {
    if (this.calls.length) this.frame();
    const target = this.guest.hit(x,y);
    const capture = this.guest.captured();
    const slot = capture === -1 ? target : capture;
    if (target !== this.hover) {
      this.dispatch(5,this.hover,x,y,{...extra,related:this.ids[target]});
      this.dispatch(4,target,x,y,{...extra,related:this.ids[this.hover]});
      this.hover = target;
      this.guest.motion(target);
      this.touch();
    }
    if (this.canvas) {
      let record = this.records.get(target);
      while (record && !record.attrs.cursor && !record.style.cursor) record = this.nodes.get(record.parent);
      this.canvas.style.cursor = record?.attrs.cursor || record?.style.cursor || 'default';
    }
    const prevented = this.dispatch(kind,slot,x,y,extra);
    if (kind === 0) this.guest.press(target, +prevented);
    if (kind === 1) {
      const click = this.guest.release(target);
      if (click !== -1) this.dispatch(2,click,x,y,extra);
    }
    if (kind === 6 && !prevented) {
      let node = this.records.get(target);
      while (node) {
        const [,,,,left,top,maxX,maxY] = node.rect;
        const x = Math.max(0,Math.min(maxX,left + (extra.deltaX || 0)));
        const y = Math.max(0,Math.min(maxY,top + (extra.deltaY || 0)));
        if (x !== left || y !== top) {
          this.ui.scrollTo(node.id,x,y);
          this.ui.dispatch?.(12,node.id,x,y,{scrollLeft:x,scrollTop:y});
          return true;
        }
        node = this.nodes.get(node.parent);
      }
    }
    if (kind === 14) this.guest.cancel();
    if (kind !== 3) { this.focusChange(); this.touch(); }
    return prevented;
  }
  edit(slot, key) {
    const record = this.records.get(slot);
    if (!record || record.kind !== 2 || 'readOnly' in record.attrs) return false;
    const text = record.text;
    const node = record.node;
    let left = node?.selectionStart ?? text.length;
    let right = node?.selectionEnd ?? text.length;
    let data = '', inputType = 'insertText';
    if (key === 'Backspace') {
      inputType = 'deleteContentBackward';
      if (left === right && left) left -= Array.from(text.slice(0,left)).at(-1).length;
    } else if (key === 'Delete') {
      inputType = 'deleteContentForward';
      if (left === right && right < text.length) right += String.fromCodePoint(text.codePointAt(right)).length;
    } else if (key === 'Enter' && 'multiline' in record.attrs) {
      data = '\n';
      inputType = 'insertLineBreak';
    } else if (key && Array.from(key).length === 1) data = key;
    else return false;
    if (this.dispatch(37,slot,0,0,{data,inputType})) return true;
    const value = text.slice(0,left) + data + text.slice(right);
    const selectionStart = left + data.length;
    this.ui.setText(record.id,value);
    this.dispatch(11,slot,0,0,{value,inputType,selectionStart,selectionEnd:selectionStart});
    return true;
  }
  key(up, extra) {
    if (this.calls.length) this.frame();
    const slot = this.guest.keyTarget();
    const prevented = this.dispatch(up ? 8 : 7,slot,0,0,extra);
    if (!up && !prevented && extra.key === 'Tab') {
      this.guest.tab(+!!extra.shiftKey);
      this.focusChange();
      this.touch();
      return true;
    }
    if (!up && !prevented && !extra.ctrlKey && !extra.metaKey && !extra.altKey) return this.edit(slot,extra.key);
    return prevented;
  }

  listen() {
    const canvas = this.canvas;
    const on = (target, type, fn) => target.addEventListener(type, fn, {signal:this.listening.signal});
    const options = e => ({
      pointerId:e.pointerId, pointerType:e.pointerType, button:e.button, buttons:e.buttons,
      ctrlKey:e.ctrlKey, altKey:e.altKey, shiftKey:e.shiftKey, metaKey:e.metaKey,
      key:e.key, code:e.code, repeat:e.repeat, deltaX:e.deltaX, deltaY:e.deltaY,
    });
    for (const [type,kind] of Object.entries({pointerdown:0,pointerup:1,pointermove:3,pointercancel:14,pointerleave:3,wheel:6})) {
      on(canvas, type, e => {
        if (kind === 0) { canvas.focus(); canvas.setPointerCapture(e.pointerId); }
        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX-rect.left)*this.width/rect.width;
        const y = (e.clientY-rect.top)*this.height/rect.height;
        if (this.pointer(kind,x,y,options(e))) e.preventDefault();
      });
    }
    for (const type of ['keydown','keyup']) on(canvas,type,e => {
      if (this.key(type === 'keyup',options(e))) e.preventDefault();
    });
    const resize = () => {
      this.width = canvas.clientWidth || defaultWidth();
      this.height = canvas.clientHeight || defaultHeight();
      this.touch();
    };
    on(globalThis,'resize',resize);
    resize();
  }
  close() {
    this.listening.abort();
    this.auto = false;
    for (const n of this.nodes.values()) n.gpu?.unconfigure();
    if (this.pending) cancelAnimationFrame(this.pending);
    if (globalThis.__ui === this.ui) { delete globalThis.__ui; delete globalThis.__silkUI; }
  }
}

export async function runJsApp({wasm,app,styles,gpuReadback,container = document.body}) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  canvas.tabIndex = 0;
  container.append(canvas);
  const host = new JsHost({canvas,gpuReadback});
  try {
    await host.load(wasm);
    if (styles) {
      const bytes = typeof styles === 'string' || styles instanceof URL ? await (await fetch(styles)).arrayBuffer() : styles;
      host.styleSheet(1,0x7fffffff,bytes);
    }
    host.listen();
    if (typeof app === 'function') await app();
    else await import(new URL(app, document.baseURI));
    host.frame();
    return host;
  } catch (error) {
    host.close();
    canvas.remove();
    throw error;
  }
}
