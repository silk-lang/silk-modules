const WebAssembly = (function(native) {
  const stamp = {};
  let suspenders;
  let traces;
  function getStack(){return traces&&traces.get(this)}
  function setStack(value){if(traces&&traces.has(this))traces.set(this,value)}
  function install(realm) {
  // Context-specific constructors close over their own operation realm.
  // Brands and guest handle identity, however, belong to the VM's store.
  const n=realm?function(op,a,b,c,d){return native(make,op,a,b,c,d)}:native;
  function home(fn){
    if(realm)Object.setPrototypeOf(fn,realm.Function.prototype);
    return fn;
  }
  function checkCode(){
    if(realm&&realm.disabled)throw new CompileError('Wasm code generation disallowed by context');
  }
  class CompileError extends Error { constructor(m){super(m);this.name='CompileError'} }
  class RuntimeError extends Error { constructor(m){super(m);this.name='RuntimeError'} }
  class LinkError extends Error { constructor(m){super(m);this.name='LinkError'} }
  class SuspendError extends Error { constructor(m){super(m);this.name='SuspendError'} }

  class Module {
    constructor(b,options) {
      checkCode();
      // Module snapshots the bytes before observable getters. Validation
      // does not, and option parsing is skipped on empty input.
      if (options && options !== stamp) {
        if (typeof ArrayBuffer === 'function' && ArrayBuffer.isView(b))
          b = new Uint8Array(b.buffer,b.byteOffset,b.byteLength).slice();
        else if (b && typeof b.slice === 'function') b = b.slice();
        if ((b.byteLength ?? b.length) === 0) throw new CompileError('Empty WebAssembly binary');
      }
      if(options===undefined)n('module',this,b);
      else n('module',this,b,parse(options));
    }
    static exports(m){return n('exports',m)}
    static imports(m){return n('imports',m)}
    static customSections(m,s){return n('custom',m,s)}
  }
  class Instance { constructor(m,i){this.exports=Object.freeze(n('instance',this,m,i))} }
  class Memory {
    constructor(d){if(d!==stamp)n('memory',this,d)}
    get buffer(){return n('buffer',this)}
    get byteLength(){return n('byteLength',this)}
    get shared(){return n('shared',this)}
    read(o,l){return n('read',this,o,l)}
    write(o,b){n('write',this,o,b)}
    grow(d){return n('grow',this,d)}
  }
  class Global {
    constructor(d,v){if(d!==stamp)n('global',this,d,v,arguments.length>1)}
    get value(){return n('get',this)}
    set value(v){n('set',this,v)}
    valueOf(){return n('get',this)}
  }
  class Table {
    constructor(d,v){if(d!==stamp)n('table',this,d,v)}
    get length(){return n('length',this)}
    get(i){return n('get',this,i)}
    set(i,v){n('set',this,i,v)}
    grow(i,v){return n('grow',this,i,v)}
  }
  class Tag { constructor(d){if(d!==stamp)n('tag',this,d)} }
  class Exception {
    constructor(t,v,options){
      if(t===stamp)return;
      if(t===tag)throw new TypeError('JSTag cannot be constructed');
      n('exception',this,t,v);
      if(options&&options.traceStack){
        if(!traces)traces=new WeakMap();
        traces.set(this,new Error().stack);
        Object.defineProperty(this,'stack',{get:getStack,set:setStack,configurable:true});
      }
    }
    get stack(){n('is',this,getTag());return undefined}
    is(t){return n('is',this,t)}
    getArg(t,i){return n('getArg',this,t,i)}
  }
  let tag;
  function getTag(){
    if(!tag)tag=realm?new Tag({parameters:['externref']}):n('jsTag');
    return tag;
  }
  class Suspending {
    constructor(fn){
      if(typeof fn !== 'function')throw new TypeError('Expected a callable');
      if(!suspenders)suspenders=new WeakMap();
      suspenders.set(this,fn);
    }
  }
  class Ticket { constructor(value){this.value=Promise.resolve(value)} }
  function promising(f){return n('promising',f)}
  async function enter(f,args) {
    let result=n('call',f,args);
    while(result instanceof Ticket){
      let failed=false;
      let value;
      try{value=await result.value}catch(error){value=error;failed=true}
      result=n('resume',f,result,value,failed);
    }
    return result;
  }

  let implementations;
  function make(k,m,length,wrapped) {
    if(k==='realm')return install(m);
    if(k==='suspending')return suspenders&&suspenders.get(m);
    if(k==='ticket')return new Ticket(m);
    if(k==='denied')return Promise.resolve(m).catch(()=>{});
    if(k==='CompileError')return new CompileError(m);
    if(k==='RuntimeError')return new RuntimeError(m);
    if(k==='LinkError')return new LinkError(m);
    if(k==='SuspendError')return new SuspendError(m);
    if(k==='function'){
      // Skip allocating an arguments array for small, synchronous exports.
      const f=wrapped?function(){return enter(f,arguments)}:
        length===0?function(){return n('apply',f)}:
        length===1?function(a){return n('apply',f,a)}:
        length===2?function(a,b){return n('apply',f,a,b)}:
        function(){return n('call',f,arguments)};
      Object.defineProperty(f,'name',{value:m,configurable:true});
      Object.defineProperty(f,'length',{value:length,configurable:true});
      return home(f);
    }
    if(k==='sharedBuffer'&&typeof SharedArrayBuffer==='function')return Object.create(SharedArrayBuffer.prototype);
    if(k==='buffer'&&typeof ArrayBuffer==='function')return Object.create(ArrayBuffer.prototype);
    if(k==='module')return Object.create(Module.prototype);
    if(k==='memory')return new Memory(stamp);
    if(k==='table')return new Table(stamp);
    if(k==='global')return new Global(stamp);
    if(k==='tag')return new Tag(stamp);
    if(k==='exception')return new Exception(stamp);
    if(k==='builtin'){
      if(!implementations)implementations=createBuiltins(RuntimeError,n,new WeakSet());
      return implementations.resolve(m);
    }
    return {};
  }
  if(!realm)native('init',make);
  // Array-like compile options and string intrinsics follow SilkJS
  // runtime/ext/web/wasm/compile_options.js, including UTF-16 semantics.
  const apply = Reflect.apply;
  const floor = Math.floor;
  const min = Math.min;
  const charCodeAt = String.prototype.charCodeAt;
  const codePointAt = String.prototype.codePointAt;
  const slice = String.prototype.slice;
  const fromCharCode = String.fromCharCode;
  const fromCodePoint = String.fromCodePoint;
  const weakAdd = typeof WeakSet === "function" && WeakSet.prototype.add;
  const weakHas = typeof WeakSet === "function" && WeakSet.prototype.has;
  function object(value) {
    return value !== null && (typeof value === 'object' || typeof value === 'function');
  }
  function utf8Lossy(value) {
    let result = '';
    let copied = 0;
    for (let i = 0; i < value.length; ++i) {
      const unit = apply(charCodeAt, value, [i]);
      if (unit < 0xd800 || unit > 0xdfff) continue;
      if (unit <= 0xdbff && i + 1 < value.length) {
        const next = apply(charCodeAt, value, [i + 1]);
        if (next >= 0xdc00 && next <= 0xdfff) { ++i; continue; }
      }
      result += apply(slice, value, [copied, i]) + '\ufffd';
      copied = i + 1;
    }
    return copied ? result + apply(slice, value, [copied]) : value;
  }
  function parse(options) {
    if (!object(options)) return undefined;
    let jsString = false;
    let constants;
    if (object(options)) {
      const builtins = options.builtins;
      if (object(builtins)) {
        const number = +builtins.length;
        const length = number > 0 ? min(floor(number), 4294967295) : 0;
        for (let i = 0; i < length; ++i) {
          if (i in builtins && builtins[i] === 'js-string') jsString = true;
        }
      }
      if ('importedStringConstants' in options) {
        const value = options.importedStringConstants;
        if (typeof value === 'string') constants = utf8Lossy(value);
      }
    }
    return { jsString, constants };
  }

  function createBuiltins(RuntimeError, native, traps) {
    function trap(message) {
      const error = new RuntimeError(message);
      apply(weakAdd, traps, [error]);
      throw error;
    }
    function cast(value) {
      if (typeof value !== 'string') trap('illegal cast');
      return value;
    }
    function nullable(value) {
      if (value !== null) cast(value);
      return value;
    }
    function arrayLength(array) {
      if (array === null) trap('dereferencing a null pointer');
      return native('stringArrayLength', array);
    }
    const builtins = [undefined, undefined,
      cast,
      function test(value) { return typeof value === 'string' ? 1 : 0; },
      function fromCharCodeBuiltin(code) { return fromCharCode(code & 0xffff); },
      function fromCodePointBuiltin(code) {
        if ((code >>> 0) > 0x10ffff) trap('Invalid code point ' + code);
        return fromCodePoint(code >>> 0);
      },
      function charCodeAtBuiltin(value, position) {
        cast(value);
        if ((position >>> 0) >= value.length) trap('string offset out of bounds');
        return apply(charCodeAt, value, [position >>> 0]);
      },
      function codePointAtBuiltin(value, position) {
        cast(value);
        if ((position >>> 0) >= value.length) trap('string offset out of bounds');
        return apply(codePointAt, value, [position >>> 0]);
      },
      function length(value) { return cast(value).length; },
      function concat(a, b) { return cast(a) + cast(b); },
      function substring(value, start, end) {
        cast(value);
        return apply(slice, value, [start >>> 0, end >>> 0]);
      },
      function equals(a, b) { return nullable(a) === nullable(b) ? 1 : 0; },
      function compare(a, b) {
        cast(a); cast(b);
        return a < b ? -1 : a > b ? 1 : 0;
      },
      function fromCharCodeArray(array, start, end) {
        const length = arrayLength(array);
        start >>>= 0; end >>>= 0;
        if (start > end || end > length) trap('array element access out of bounds');
        let result = '';
        // Bounded chunks avoid argument-stack overflow and preserve lone UTF16
        // surrogates; no UTF8 round trip or second JavaScript engine is involved.
        while (start < end) {
          const units = [];
          const stop = min(start + 512, end);
          while (start < stop) units[units.length] = native('stringArrayGet', array, start++);
          result += apply(fromCharCode, undefined, units);
        }
        return result;
      },
      function intoCharCodeArray(value, array, start) {
        cast(value);
        const length = arrayLength(array);
        start >>>= 0;
        if (start > length || value.length > length - start)
          trap('array element access out of bounds');
        for (let i = 0; i < value.length; ++i)
          native('stringArraySet', array, start + i, apply(charCodeAt, value, [i]));
        return value.length;
      },
    ];
    return {
      resolve(id) { return builtins[id]; },
      isTrap(error) { return object(error) && apply(weakHas, traps, [error]); },
    };
  }

  function validate(b,options){
    if(options===undefined)return n('validate',b);
    return withOptions(b,options);
  }
  function withOptions(b,options){
    let config;
    try{config=parse(options)}catch(_){return false}
    return n('validate',b,config);
  }
  function compile(b,options){
    try{return Promise.resolve(new Module(b,options))}
    catch(error){return Promise.reject(error)}
  }
  function instantiate(b,i,options){
    try {
      if(n('isModule',b))return Promise.resolve(new Instance(b,i));
      const m=new Module(b,options);
      return Promise.resolve({module:m,instance:new Instance(m,i)});
    } catch(error){return Promise.reject(error)}
  }
  function streamError(message,code){
    const error=new TypeError(message);
    error.code=code;
    return error;
  }
  async function compileStreaming(source,options){
    checkCode();
    const config=parse(options);
    const response=await source;
    if(!(response instanceof Response))
      throw streamError('Expected a Response','ERR_INVALID_ARG_TYPE');
    if(!response.ok||response.bodyUsed||response.headers.get('Content-Type')!=='application/wasm')
      throw streamError('Invalid WebAssembly response','ERR_WEBASSEMBLY_RESPONSE');
    const chunks=[];
    let size=0;
    if(response.body){
      const reader=response.body.getReader();
      try{
        while(true){
          const item=await reader.read();
          if(item.done)break;
          const part=item.value;
          if(!ArrayBuffer.isView(part)&&!(part instanceof ArrayBuffer)){
            const error=streamError('Expected a byte chunk','ERR_INVALID_ARG_TYPE');
            await reader.cancel(error);
            throw error;
          }
          // Stream producers may reuse or detach their buffers.
          const view=ArrayBuffer.isView(part)?new Uint8Array(part.buffer,part.byteOffset,part.byteLength):new Uint8Array(part);
          chunks.push(view.slice());
          size+=view.byteLength;
        }
      }finally{reader.releaseLock()}
    }
    const bytes=chunks.length===1?chunks[0]:new Uint8Array(size);
    if(chunks.length>1){
      let offset=0;
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
    }
    const module=Object.create(Module.prototype);
    n('module',module,bytes,config);
    if(response.url)n('url',module,response.url);
    return module;
  }
  async function instantiateStreaming(source,imports,options){
    const module=await compileStreaming(source,options);
    return {module,instance:new Instance(module,imports)};
  }
  if(realm)for(const C of [Module,Instance,Global,Memory,Table,Tag,Exception,Suspending])home(C);
  return {Module,Instance,Global,Memory,Table,Tag,Exception,CompileError,RuntimeError,LinkError,SuspendError,
          validate,compile,instantiate,compileStreaming,instantiateStreaming,Suspending,promising,get JSTag(){return getTag()}};
  }
  return install();
})(globalThis.__silkWasm);
globalThis.WebAssembly=WebAssembly;
