(function(n){
  const cache=Object.create(null);
  let scheduled=false;
  function turn(){
    if(n("pump")||n("alive"))setImmediate(turn);
    else scheduled=false;
  }
  function schedule(){
    if(!scheduled&&typeof setImmediate==="function"&&n("alive")){
      scheduled=true;
      setImmediate(turn);
    }
  }
  function wrapper(id,name){
    function method(...args){
      const result=n("call",id,this,this instanceof method?method:undefined,args);
      schedule();
      return result;
    }
    Object.defineProperty(method,"name",{value:name,configurable:true});
    return method;
  }
  const arrays=[Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,
    Uint32Array,Float32Array,Float64Array,BigInt64Array,BigUint64Array,Float16Array];
  function typed(owner,kind,offset,count){
    if(kind===20)return Buffer.from(owner,offset,count);
    if(kind===21)return new DataView(owner,offset,count);
    const Constructor=arrays[kind];
    return new Constructor(owner,offset,count);
  }
  function keys(value,mode,filter,convert){
    const out=[],seen=[];
    let obj=value;
    while(obj!=null){
      const names=Object.getOwnPropertyNames(obj);
      if(!(filter&16)&&Object.getOwnPropertySymbols)names.push(...Object.getOwnPropertySymbols(obj));
      for(const name of names){
        if(seen.includes(name))continue;
        seen.push(name);
        if((filter&8)&&typeof name==="string")continue;
        const d=Object.getOwnPropertyDescriptor(obj,name);
        if(!d||((filter&1)&&!d.writable)||((filter&2)&&!d.enumerable)||((filter&4)&&!d.configurable))continue;
        out.push(!convert&&typeof name==="string"&&String(Number(name))===name&&Number(name)>=0&&Number(name)<4294967295&&Math.floor(Number(name))===Number(name)?Number(name):name);
      }
      if(mode)break;
      obj=Object.getPrototypeOf(obj);
    }
    return out;
  }
  n("init",function(op,a,b,c,d,e){
    if(op==="function")return wrapper(a,b);
    if(op==="define"){
      const desc={enumerable:!!(d&2),configurable:!!(d&4)};
      if(e){desc.get=c[0];desc.set=c[1]}else{desc.value=c;desc.writable=!!(d&1)}
      Object.defineProperty(a,b,desc);return a;
    }
    if(op==="set"){a[b]=c;return true}
    if(op==="get")return a[b];
    if(op==="has")return b in a;
    if(op==="own")return Object.prototype.hasOwnProperty.call(a,b);
    if(op==="delete")return delete a[b];
    if(op==="proto")return Object.getPrototypeOf(a);
    if(op==="keys")return keys(a,b,c,d);
    if(op==="invoke")return a.apply(b,c);
    if(op==="construct")return new a(...c);
    if(op==="instance")return a instanceof b;
    if(op==="global")return globalThis;
    if(op==="symbol")return Symbol(a);
    if(op==="sharedSymbol")return Symbol.for(a);
    if(op==="external")return Object.create(null);
    if(op==="date")return typeof Date==="function"?new Date(a):{getTime(){return a},valueOf(){return a}};
    if(op==="isDate")return typeof Date==="function"?a instanceof Date:!!(a&&typeof a.getTime==="function");
    if(op==="time")return a.getTime();
    if(op==="error"){
      const error=a==="TypeError"?new TypeError(c):a==="RangeError"?new RangeError(c):a==="SyntaxError"?new SyntaxError(c):new Error(c);
      error.name=a;if(b!==undefined)error.code=b;return error;
    }
    if(op==="fatal")return typeof process==="object"&&process.emit("uncaughtException",a);
    if(op==="isError")return a instanceof Error;
    if(op==="number")return Number(a);
    if(op==="bool")return !!a;
    if(op==="object")return Object(a);
    if(op==="string")return String(a);
    if(op==="freeze")return Object.freeze(a);
    if(op==="seal")return Object.seal(a);
    if(op==="buffer")return Object.create(ArrayBuffer.prototype);
    if(op==="view")return typed(a,b,c,d);
    if(op==="promise"){
      const pair={};
      pair.value=new Promise((resolve,reject)=>{pair.resolve=resolve;pair.reject=reject});
      return pair;
    }
    if(op==="isPromise")return a instanceof Promise;
    if(op==="resolve")return a.resolve(b);
    if(op==="reject")return a.reject(b);
    throw new Error("unknown Node-API operation "+op);
  });
  function load(path,fresh,refresh){
    if(typeof path!=="string"||!path.length)throw new TypeError("Expected addon filename");
    if(!fresh&&!refresh&&cache[path])return cache[path];
    if(typeof process==="object")void process.report;
    const result=n("load",path,fresh);
    schedule();
    if(!fresh)cache[path]=result;
    return result;
  }
  globalThis.napiRequire=(path,refresh)=>load(path,false,refresh);
  globalThis.napiPump=()=>n("pump");
  globalThis.napiCollect=()=>{
    if(n("trace")&&typeof setImmediate==="function")setImmediate(()=>n("finalize"));
  };
  if(typeof process==="object")process.dlopen=(m,path)=>{m.exports=load(path,true)};
})(globalThis.__silkNapi);
