// Commands use a four-byte little-endian length and one response per batch.
// Keep application logs on stderr. Node and Vel own opposite ends of two
// blocking pipes. The protocol never depends on libuv's private handles.
import { readFileSync, readSync, writeSync } from 'node:fs';
import { attachCanvas,release,installImages } from './images.mjs';
import { Console } from 'node:console';

globalThis.console = new Console(process.stderr, process.stderr);
globalThis.print = console.log;
const limit = 16 * 1024 * 1024;
function read(buffer) {
  for (let at=0; at<buffer.length;) {
    const n = readSync(0, buffer, at, buffer.length-at);
    if (!n) throw new Error("Vel UI host closed its response pipe");
    at += n;
  }
}
class Reference {
  constructor(id) {
    if (!Number.isInteger(id) || id<0 || id>65535) throw new RangeError("Invalid UI node ID");
    this.id = id;
  }
}

class Wire {
  bytes = Buffer.allocUnsafe(8192);
  at = 4;
  reserve(n) {
    const size = this.at + n;
    if (size <= this.bytes.length) return;
    if (size > limit + 4) throw new RangeError("UI batch exceeds 16 MiB");
    const next = Buffer.allocUnsafe(Math.min(limit+4, Math.max(this.bytes.length*2,size)));
    this.bytes.copy(next,0,0,this.at);
    this.bytes = next;
  }
  byte(n) { this.reserve(1); this.bytes[this.at++] = n; }
  word(n) { this.reserve(4); this.at = this.bytes.writeUInt32LE(n,this.at); }
  string(s) {
    const n = Buffer.byteLength(s);
    this.word(n);
    this.reserve(n);
    this.at += this.bytes.write(s,this.at,n);
  }
  value(v,depth=0) {
    if (depth>16) throw new RangeError("UI argument too deep");
    if (v===undefined) return this.byte(0);
    if (v===null) return this.byte(1);
    if (typeof v==='boolean') return this.byte(v?3:2);
    if (typeof v==='number') {
      this.byte(4);
      this.reserve(8);
      this.at = this.bytes.writeDoubleLE(v,this.at);
    } else if (typeof v==='string') {
      this.byte(5); this.string(v);
    } else if (Array.isArray(v)) {
      this.byte(6); this.word(v.length);
      for (const elem of v) this.value(elem,depth+1);
    } else if (v instanceof Reference) {
      this.byte(8); this.word(v.id);
    } else if (typeof v==='object') {
      const keys = Object.keys(v);
      this.byte(7); this.word(keys.length);
      for (const key of keys) { this.string(key); this.value(v[key],depth+1); }
    } else throw new TypeError("Invalid UI argument");
  }
  add(code,args) {
    if (args.length>5) throw new TypeError("Too many UI arguments");
    const mark = this.at;
    try {
      this.byte(code); this.byte(args.length);
      for (const arg of args) this.value(arg);
    } catch (error) {
      this.at = mark;
      throw error;
    }
  }
  exchange() {
    this.bytes.writeUInt32LE(this.at-4,0);
    for (let offset=0; offset<this.at;) {
      const written = writeSync(1,this.bytes,offset,this.at-offset);
      if (!written) throw new Error("UI request pipe closed");
      offset += written;
    }
    this.at = 4;
    const prefix = this.bytes.subarray(0,4);
    read(prefix);
    const length = prefix.readUInt32LE();
    if (length>limit+256) throw new RangeError("Oversize UI response");
    const result = Buffer.allocUnsafe(length);
    read(result);
    return result;
  }
  flush() {
    if (this.at===4) return;
    const [success, value] = JSON.parse(this.exchange().toString());
    if (!success) {
      const ErrorType = { TypeError, RangeError, SyntaxError }[value.name] ?? Error;
      throw new ErrorType(value.message);
    }
    return value;
  }
}

const methods = ['create','append','insertBefore','root','setText','listen','attribute','style','clearStyle','capture','focus','remove','destroy','scrollTo','blur','restyle'];
const wire = new Wire();
// The npm core interns font lists above 0xffff. Vel's inline CSS parser
// takes the original names, just like the unbundled core module.
const families = new Map(), icons = new Map(), iconNodes = new Set();
const contexts = new WeakMap(), parents = new Map(), nodes = new Map(), testIds = new Map(), dirty = new Set(), cache = new Map();
let styled = false;
function ref(node) { return node ? new Reference(node._id) : null; }

function syncNodes() {
  for (const id of dirty) {
    const node = nodes.get(id);
    if (!node) continue;
    const { _id, localName, nodeType, _attrs } = node;
    wire.add(118, [ref(node), {_id,localName,nodeType,_attrs,
      parentNode:ref(node.parentNode), childNodes:node.childNodes.map(ref),
      style:{ _text:node.style._text },
      _sheets:node._sheets.map(s=>({_text:s._text,_disabled:s._disabled})),
    }]);
    if (wire.at > 524288) wire.flush();
  }
  dirty.clear();
}

function mutation(code,id,x,y) {
  if (code===0) {
    const value = new Reference(id);
    if (y) {
      nodes.set(id,y);
      const element=y, style=y.style;
      if (x===5) attachCanvas(y);
      if (x===5) for (const prop of ['width','height']) {
        let n=y[prop];
        Object.defineProperty(y,prop,{get:()=>n,set:size=>{
          n=Number(size)>>>0;
          contexts.get(element)?._resized();
        }});
      }
      Object.defineProperty(y,'style',{configurable:true,enumerable:true,
        get:()=>style,set:v=>{ if (typeof v==='string') style.cssText=v; else style.set(v); }});
    }
    y = value;
  }
  dirty.add(id);
  if (code===1 || code===2) {
    dirty.add(x);
    if (parents.has(x)) dirty.add(parents.get(x));
    parents.set(x,id);
  }
  if (code===11 || code===12) {
    if (parents.has(id)) dirty.add(parents.get(id));
    parents.delete(id);
  }
  if (code===12) {
    const node=nodes.get(id);
    if (iconNodes.delete(id)) release({nodeId:id});
    if (node?._kind===3 || node?._kind===5) release(node);
    nodes.delete(id);
    testIds.delete(id);
  }
  if (code===15) {
    styled = true;
    for (const key of nodes.keys()) dirty.add(key);
  }
  if (code===7 && families.size && typeof x==='string' && x.includes('font-family:'))
    x=x.replace(/(^|;)font-family:(\d+)(?=;|$)/g,(raw,prefix,id)=>
      families.has(+id) ? prefix+'font-family:'+families.get(+id) : raw);
  if (code===6 && x==='testId') testIds.set(id,y);
  wire.add(code,[id,x,y]);
  if (code===6 || wire.at>524288) return wire.flush();
}
function invoke(code,...args) {
  if (code>=0 && code<methods.length) return mutation(code,...args);
  if (code===106 || code===112) {
    syncNodes();
    args[0] = ref(args[0]);
    if (code===106) args[2] = ref(args[2]);
  }
  if (styled && (code===115 || code===117)) syncNodes();
  // Only immutable CSS results are shared. Missing and null arguments
  // have different meanings in CSS.supports.
  if ((code>=100 && code<=105 || code>=108 && code<=110) &&
      args.every(v=>typeof v==='string' || Number.isFinite(v))) {
    const key = JSON.stringify([code,...args]);
    if (cache.has(key)) return cache.get(key);
    wire.add(code,args);
    const result = wire.flush();
    if (cache.size>=2048) cache.clear();
    cache.set(key,result);
    return result;
  }
  wire.add(code,args);
  return wire.flush();
}
let scheduled;
export function install({manual = false, open, native=(id,...args)=>invoke(122,id,...args), gpu} = {}) {
  globalThis.window = globalThis;
  globalThis.__velUI = invoke;
  const host = globalThis.__ui = {
    native,
    flush:()=>wire.flush(),
    defineIcon(id,markup) { icons.set(id,Buffer.from(markup)); },
    release(id) { icons.delete(id); },
    source(id,key) {
      if (!key) { iconNodes.delete(id); release({nodeId:id}); return; }
      const xml = icons.get(key);
      if (!xml) throw new RangeError("Undefined SVG icon");
      const prefix = Buffer.allocUnsafe(4);
      prefix.writeUInt32LE(id);
      if (imageRequest(133,Buffer.concat([prefix,xml]))[0]!==1)
        throw new TypeError("Invalid SVG icon");
      iconNodes.add(id);
    },
    fontFamily(id,names) { families.set(id,String(names)); },
    requestFrame() { if (!manual && !scheduled) scheduled=setTimeout(frame,16); },
    scale:()=>1,
    matchMedia:query=>invoke(121,query,innerWidth,innerHeight),
    clipboardApi:()=>readFileSync(new URL('./clipboard.js',import.meta.url),'utf8'),
    canvas2dEnabled:()=>true,
    canvas2dApi:()=>readFileSync(new URL('../canvas/canvas2d.js',import.meta.url),'utf8'),
    canvasContext(canvas,type,options) {
      if (type!=='2d') return null;
      const context=host.canvas2dLoad().context(canvas,options);
      contexts.set(canvas,context);
      return context;
    },
    gpuEnabled:()=>!!gpu,
    gpuApi:()=>gpu,
    open:address=>open?.(address),
    nativeStart(call,id,...args) {
      Promise.resolve().then(()=>{
        if (!native) throw new TypeError("No native provider");
        return native(id,...args);
      }).then(value=>host.nativeDone(call,0,value),
              error=>host.nativeDone(call,error instanceof TypeError?1:2,error.message));
    },
  };
  for (const [code,name] of methods.entries()) host[name] = (...args)=>mutation(code,...args);
  let rgba, png, geometry=[];
  host.canvas2dColor = text=>{
    const c=invoke(113,text);
    if (c===undefined) return 0;
    geometry=[c>>>24,(c>>>16)&255,(c>>>8)&255,c&255].map(n=>n/255);
    return 4;
  };
  host.canvas2dText = (key,text)=>{ geometry=invoke(127,key,text); };
  host.canvas2d = commands=>{
    if (imageRequest(125,bytes(commands))[0]!==1) throw new RangeError("Invalid Canvas2D command stream");
  };
  host.canvas2dRead = (id,x,y,w,h,data)=>{
    const prefix=Buffer.allocUnsafe(20);
    for (const [i,v] of [id,x,y,w,h].entries()) prefix.writeUInt32LE(v>>>0,4*i);
    const pixels=imageRequest(126,prefix);
    if (pixels.length!==data.length) throw new RangeError("Invalid Canvas2D read size");
    data.set(pixels);
  };
  const bytes = view=>Buffer.from(view.buffer,view.byteOffset,view.byteLength);
  host.imageDecode = view=>{
    rgba = imageRequest(123,bytes(view));
    if (rgba.length<8) return 0;
    geometry=[rgba.readUInt32LE(),rgba.readUInt32LE(4)];
    return 2;
  };
  host.geometry = index=>geometry[index];
  host.imageTake = view=>{ view.set(rgba.subarray(8)); rgba=undefined; };
  host.pngEncode = (width,height,view)=>{
    if (!Number.isInteger(width) || !Number.isInteger(height) || width<1 || height<1 || view.byteLength!==4*width*height) return 0;
    const prefix = Buffer.allocUnsafe(8);
    prefix.writeUInt32LE(width,0);
    prefix.writeUInt32LE(height,4);
    png = imageRequest(124,Buffer.concat([prefix,bytes(view)]));
    return png.length;
  };
  host.pngTake = view=>{ view.set(png); png=undefined; };
  installImages(host);
  let text='', header='', body='';
  host.clipboardRead = id=>queueMicrotask(()=>host.clipboard(id,text));
  host.clipboardReadItem = id=>queueMicrotask(()=>host.clipboardItem(id,header,body));
  host.clipboardWrite = (id,value)=>{
    text=value;
    body=Buffer.from(value).toString('latin1');
    header='text/plain '+body.length;
    queueMicrotask(()=>host.clipboard(id));
  };
  host.clipboardWriteItem = (id,types,binary)=>{
    header=types; body=binary; text='';
    let at=0;
    for (const line of types.split('\n')) {
      const [type,length] = line.split(' ');
      if (type==='text/plain') text=Buffer.from(body.slice(at,at+Number(length)),'latin1').toString();
      at+=Number(length);
    }
    queueMicrotask(()=>host.clipboard(id));
  };
  process.on('exit',()=>wire.flush());
}
export function frame(time=performance.now()) {
  scheduled = undefined;
  __ui.frame(time);
  __ui.observe?.();
  wire.flush();
}
export function snapshot() { return invoke(117,innerWidth,innerHeight); }
export function testId(name) {
  for (const [id,idName] of testIds) if (name===idName) return id;
  throw new Error("testId not found " + name);
}

// Source and V8 cachedData stay opaque binary for this round trip. Only
// the Vel launcher chooses where an application may store an image.
export function imageRequest(code,data) {
  if (data.length>=limit) throw new RangeError('UI payload exceeds 16 MiB');
  if (code>=130 && styled) syncNodes();
  wire.flush();
  wire.byte(code);
  wire.reserve(data.length);
  data.copy(wire.bytes,wire.at);
  wire.at+=data.length;
  return wire.exchange();
}
