function optionalArg(args,i){return i<args.length?args[i]:undefined}
function byteError(type,code,message){const e=new type(message);e.code=code;throw e}
function byteCheck(x,max){if(typeof x!=='number'||!(x>=0&&x<=max)||x!==Math.floor(x))byteError(RangeError,'ERR_OUT_OF_RANGE','Expected a non-negative integer');return x}
function byteClamp(value,size,relative){
 if(typeof value==='object'&&value)value=value.valueOf();
 let x=Number(value)||0;
 if(relative&&x<0)x+=size;
 return x<0?0:x>size?size:Math.floor(x)
}
function byteIndex(v){
 const n=Math.trunc(+v||0);
 if(n<0||n>9007199254740991)throw new RangeError('Invalid byte offset');
 return n
}
function bufferIndex(v){
 if(v===undefined)return 0;
 v=+v;const x=v!==v?0:Math.trunc(v)+0;
 if(x<0||x>9007199254740991)throw new RangeError('Invalid array buffer length');
 return x
}
function bufferMaximum(options){
 if(options===null||typeof options!=='object'&&typeof options!=='function')return undefined;
 const max=options.maxByteLength;
 return max===undefined?undefined:bufferIndex(max)
}
function bufferCreate(view,size,max,shared){
 if(max!==undefined&&size>max)throw new RangeError('Array buffer length exceeds maxByteLength');
 if(size>268435456||max>268435456)throw new RangeError('Array buffer allocation failed');
 native('b:init',view,size,max,shared)
}
function bufferRequire(O,kind){if(native('b:kind',O)!==kind)throw new TypeError('Receiver is not '+(kind===13?'an ArrayBuffer':'a SharedArrayBuffer'))}
function bufferSpecies(O,D){
 const C=O.constructor;
 if(C===undefined)return D;
 if(C===null||typeof C!=='object'&&typeof C!=='function')throw new TypeError('constructor is not an object');
 const S=C[Symbol.species];
 if(S===undefined||S===null)return D;
 if(isConstructor(S))return S;
 throw new TypeError('Symbol.species is not a constructor')
}
function bufferSlice(O,start,end,kind,D){
 const n=native('b:bytes',O);
 let first=typedInteger(start);first=first<0?Math.max(n+first,0):Math.min(first,n);
 let last=end===undefined?n:typedInteger(end);last=last<0?Math.max(n+last,0):Math.min(last,n);
 const size=last>first?last-first:0;
 const out=typedConstruct(bufferSpecies(O,D),[size]);
 bufferRequire(out,kind);
 if(kind===13&&native('b:detached',out))throw new TypeError('ArrayBuffer is detached');
 if(out===O)throw new TypeError('Species constructor returned the same buffer');
 if(native('b:bytes',out)<size)throw new TypeError('Species constructor returned a buffer that is too small');
 if(kind===13&&native('b:detached',O))throw new TypeError('ArrayBuffer is detached');
 const current=native('b:bytes',O);
 if(first<current)native('b:copy',O,out,0,first,Math.min(first+size,current));
 return out
}
function bufferTransfer(O,length,fixed){
 bufferRequire(O,13);
 const size=length===undefined?native('b:bytes',O):bufferIndex(length);
 if(native('b:detached',O))throw new TypeError('ArrayBuffer is detached');
 if(!fixed&&native('b:resizable',O)&&size>native('b:maximum',O))throw new RangeError('New length exceeds maxByteLength');
 if(size>268435456)throw new RangeError('Array buffer allocation failed');
 return native('b:transfer',O,Object.create(ArrayBufferPrototype),size,fixed)
}
class ArrayBuffer{
 constructor(length){
  const size=bufferIndex(length),max=bufferMaximum(optionalArg(arguments,1));
  bufferCreate(this,size,max,false)
 }
 static isView(arg){return native('b:view',arg)}
 static get [Symbol.species](){return this}
 get byteLength(){bufferRequire(this,13);return native('b:bytes',this)}
 get maxByteLength(){bufferRequire(this,13);return native('b:detached',this)?0:native('b:resizable',this)?native('b:maximum',this):native('b:bytes',this)}
 get resizable(){bufferRequire(this,13);return native('b:resizable',this)}
 get detached(){bufferRequire(this,13);return native('b:detached',this)}
 resize(newLength){
  bufferRequire(this,13);
  if(!native('b:resizable',this))throw new TypeError('ArrayBuffer is not resizable');
  const size=bufferIndex(newLength);
  if(native('b:detached',this))throw new TypeError('ArrayBuffer is detached');
  if(size>native('b:maximum',this))throw new RangeError('New length exceeds maxByteLength');
  native('b:resize',this,size,false)
 }
 slice(start,end){
  bufferRequire(this,13);
  if(native('b:detached',this))throw new TypeError('ArrayBuffer is detached');
  return bufferSlice(this,start,end,13,ArrayBuffer)
 }
 transfer(){return bufferTransfer(this,optionalArg(arguments,0),false)}
 transferToFixedLength(){return bufferTransfer(this,optionalArg(arguments,0),true)}
}
const ArrayBufferPrototype=ArrayBuffer.prototype;
Object.defineProperty(ArrayBuffer.prototype,Symbol.toStringTag,{value:'ArrayBuffer',configurable:true});
class SharedArrayBuffer{
 constructor(length){
  const size=bufferIndex(length),max=bufferMaximum(optionalArg(arguments,1));
  bufferCreate(this,size,max,true)
 }
 static get [Symbol.species](){return this}
 get byteLength(){bufferRequire(this,14);return native('b:bytes',this)}
 get growable(){bufferRequire(this,14);return native('b:resizable',this)}
 get maxByteLength(){bufferRequire(this,14);return native('b:resizable',this)?native('b:maximum',this):native('b:bytes',this)}
 grow(newLength){
  bufferRequire(this,14);
  if(!native('b:resizable',this))throw new TypeError('SharedArrayBuffer is not growable');
  const size=bufferIndex(newLength);
  if(size<native('b:bytes',this))throw new RangeError('SharedArrayBuffer cannot shrink');
  if(size>native('b:maximum',this))throw new RangeError('New length exceeds maxByteLength');
  native('b:resize',this,size,false)
 }
 slice(start,end){bufferRequire(this,14);return bufferSlice(this,start,end,14,SharedArrayBuffer)}
}
Object.defineProperty(SharedArrayBuffer.prototype,Symbol.toStringTag,{value:'SharedArrayBuffer',configurable:true});
function bytesInit(view,source,offset,size,node,clamp){
 let backing;
 if(native('b:store',source)){
  backing=source;
  if(offset===undefined)offset=0;
  offset=byteIndex(offset);if(size!==undefined)size=byteIndex(size);if(backing.detached)throw new TypeError();
  byteCheck(offset,backing.byteLength);
  if(size!==undefined)byteCheck(size,backing.byteLength-offset)
 }else{
  backing=Object.create(ArrayBuffer.prototype);
  if(source&&source.type==='Buffer'&&Array.isArray(source.data))source=source.data;
  if(source&&typeof source==='object'&&!Array.isArray(source)&&!ArrayBuffer.isView(source))source=Array.from(source);
  native('b:init',backing,source,typeof source==='string'?offset:typeof source==='object'?clamp:undefined);
  offset=0;size=backing.byteLength
 }
 native('b:bind',view,backing,offset,size,node)
}
// %TypedArray% and its constructors follow ECMA-262 23.2. Natives read the
// view slots directly, so own properties named length, buffer or
// constructor on a receiver cannot change what these methods observe.
const typedWidths=[1,1,1,2,2,4,4,4,8,8,8,2];
const typedConstruct=Reflect.construct;
const typedArraySort=Array.prototype.sort;
const typedArrayValues=Array.prototype.values;
const typedArrayKeys=Array.prototype.keys;
const typedArrayEntries=Array.prototype.entries;
const typedBig=kind=>kind===9||kind===10;
function typedInteger(v){v=+v;return v!==v?0:Math.trunc(v)+0}
function typedRelative(v,n){const x=typedInteger(v);return x<0?(x+n<0?0:x+n):x>n?n:x}
function typedToIndex(v){
 if(v===undefined)return 0;
 const x=typedInteger(v);
 if(x<0||x>9007199254740991)throw new RangeError('Invalid typed array index');
 return x
}
function typedToLength(v){const x=typedInteger(v);return x<=0?0:x>9007199254740991?9007199254740991:x}
function typedValidate(O){return native('b:count',O)}
function typedSize(O){return native('b:size',O)}
function typedKind(O){return native('b:kind',O)}
function typedRequire(O){if(!(typedKind(O)<12))throw new TypeError('Receiver is not a typed array')}
function typedCallable(f){if(typeof f!=='function')throw new TypeError(String(f)+' is not a function')}
function isConstructor(f){
 if(typeof f!=='function')return false;
 try{typedConstruct(String,[],f);return true}catch(e){return false}
}
const typedScratch={};
function typedCoerce(kind,value){
 if(!typedBig(kind))return +value;
 const t=typedScratch.big||(typedScratch.big=new BigInt64Array(1));
 t[0]=value;return t[0]
}
function typedSpecies(O){
 const D=typedDefaults[typedKind(O)],C=O.constructor;
 if(C===undefined)return D;
 if(C===null||typeof C!=='object'&&typeof C!=='function')throw new TypeError('constructor is not an object');
 const S=C[Symbol.species];
 if(S===undefined||S===null)return D;
 if(isConstructor(S))return S;
 throw new TypeError('Symbol.species is not a constructor')
}
function typedCreate(C,args){
 const out=typedConstruct(C,args),n=typedValidate(out);
 if(args.length===1&&typeof args[0]==='number'&&n<args[0])throw new TypeError('Derived typed array is too short');
 return out
}
function typedSpeciesCreate(O,args){
 const out=typedCreate(typedSpecies(O),args);
 if(typedBig(typedKind(O))!==typedBig(typedKind(out)))throw new TypeError('Content types differ');
 return out
}
function typedSame(O,n){return new typedDefaults[typedKind(O)](n)}
function typedAllocate(view,kind,length){
 const size=length*typedWidths[kind];
 if(size>268435456)throw new RangeError('Invalid typed array length: '+length);
 native('b:typed',view,new ArrayBuffer(size),0,size,kind)
}
function typedList(source,method){
 const it=method.call(source);
 if(it===null||typeof it!=='object'&&typeof it!=='function')throw new TypeError('Result of the Symbol.iterator method is not an object');
 const next=it.next,values=[];
 for(;;){
  const r=next.call(it);
  if(r===null||typeof r!=='object'&&typeof r!=='function')throw new TypeError('Iterator result is not an object');
  if(r.done)return values;
  values[values.length]=r.value
 }
}
function typedInit(view,kind,args){
 const first=args[0];
 if(first===null||typeof first!=='object'&&typeof first!=='function')return typedAllocate(view,kind,typedToIndex(first));
 const source=typedKind(first);
 if(source<12){
  const n=typedValidate(first);
  if(typedBig(source)!==typedBig(kind))throw new TypeError('Content types differ');
  typedAllocate(view,kind,n);
  if(n)native('b:set',view,first,0);
  return
 }
 if(source===13||source===14){
  const width=typedWidths[kind],offset=typedToIndex(args[1]),length=args[2];
  if(offset%width)throw new RangeError('Start offset must be a multiple of '+width);
  const count=length===undefined?undefined:typedToIndex(length);
  if(native('b:detached',first))throw new TypeError('ArrayBuffer is detached');
  const total=native('b:bytes',first);
  if(count===undefined){
   if(!native('b:resizable',first)&&total%width)throw new RangeError('Buffer length must be a multiple of '+width);
   if(offset>total)throw new RangeError('Start offset is outside the buffer');
   native('b:typed',view,first,offset,native('b:resizable',first)?undefined:total-offset,kind)
  }else{
   if(offset+count*width>total)throw new RangeError('Invalid typed array length: '+count);
   native('b:typed',view,first,offset,count*width,kind)
  }
  return
 }
 const method=first[Symbol.iterator];
 if(method!==undefined&&method!==null){
  typedCallable(method);
  const values=typedList(first,method),n=values.length;
  typedAllocate(view,kind,n);
  for(let k=0;k<n;k++)view[k]=values[k];
  return
 }
 const n=typedToLength(first.length);
 typedAllocate(view,kind,n);
 for(let k=0;k<n;k++)view[k]=first[k]
}
function numericOrder(a,b){
 if(a!==a)return b!==b?0:1;
 if(b!==b)return -1;
 if(a===0&&b===0)return 1/a-1/b;
 return a<b?-1:a>b?1:0
}
function typedSorted(O,n,compare){
 const values=[];
 for(let i=0;i<n;i++)values[i]=O[i];
 typedArraySort.call(values,compare===undefined?numericOrder:(a,b)=>{const v=+compare(a,b);return v!==v?0:v});
 return values
}
class TypedArray{
 static get [Symbol.species](){return this}
 constructor(){throw new TypeError('Abstract class TypedArray not directly constructable')}
 static from(source){
  const C=this,mapfn=optionalArg(arguments,1),thisArg=optionalArg(arguments,2);
  if(!isConstructor(C))throw new TypeError('TypedArray.from: this is not a constructor');
  if(mapfn!==undefined)typedCallable(mapfn);
  const method=source[Symbol.iterator];
  if(method!==undefined&&method!==null){
   typedCallable(method);
   const values=typedList(source,method),n=values.length,target=typedCreate(C,[n]);
   for(let k=0;k<n;k++)target[k]=mapfn===undefined?values[k]:mapfn.call(thisArg,values[k],k);
   return target
  }
  const items=Object(source),n=typedToLength(items.length),target=typedCreate(C,[n]);
  for(let k=0;k<n;k++){const v=items[k];target[k]=mapfn===undefined?v:mapfn.call(thisArg,v,k)}
  return target
 }
 static of(){
  const n=arguments.length,C=this;
  if(!isConstructor(C))throw new TypeError('TypedArray.of: this is not a constructor');
  const target=typedCreate(C,[n]);
  for(let k=0;k<n;k++)target[k]=arguments[k];
  return target
 }
 at(index){
  const n=typedValidate(this),x=typedInteger(index),k=x>=0?x:n+x;
  if(k<0||k>=n)return undefined;
  return this[k]
 }
 copyWithin(target,start){
  const n=typedValidate(this),end=optionalArg(arguments,2);
  const to=typedRelative(target,n),from=typedRelative(start,n),last=end===undefined?n:typedRelative(end,n);
  let count=Math.min(last-from,n-to);
  if(count>0){
   const size=typedValidate(this);
   count=Math.min(count,size-from,size-to);
   if(count>0)native('b:within',this,to,from,from+count)
  }
  return this
 }
 entries(){typedValidate(this);return typedArrayEntries.call(this)}
 keys(){typedValidate(this);return typedArrayKeys.call(this)}
 values(){typedValidate(this);return typedArrayValues.call(this)}
 fill(value){
  const n=typedValidate(this),kind=typedKind(this),start=optionalArg(arguments,1),end=optionalArg(arguments,2);
  value=typedCoerce(kind,value);
  const k=typedRelative(start,n);let last=end===undefined?n:typedRelative(end,n);
  const size=typedValidate(this);
  if(last>size)last=size;
  if(k<last)native('b:typedFill',this,value,k,last);
  return this
 }
 filter(callback){
  const n=typedValidate(this),thisArg=optionalArg(arguments,1),kept=[];
  typedCallable(callback);
  for(let k=0;k<n;k++){const v=this[k];if(callback.call(thisArg,v,k,this))kept[kept.length]=v}
  const out=typedSpeciesCreate(this,[kept.length]);
  for(let k=0;k<kept.length;k++)out[k]=kept[k];
  return out
 }
 includes(search){
  const n=typedValidate(this);
  if(n===0)return false;
  let k=typedInteger(optionalArg(arguments,1));
  if(k===Infinity)return false;
  if(k<0){k+=n;if(k<0)k=0}
  const size=typedSize(this);
  for(;k<n;k++){const v=k<size?this[k]:undefined;if(v===search||v!==v&&search!==search)return true}
  return false
 }
 indexOf(search){
  const n=typedValidate(this);
  if(n===0)return -1;
  let k=typedInteger(optionalArg(arguments,1));
  if(k===Infinity)return -1;
  if(k<0){k+=n;if(k<0)k=0}
  const size=Math.min(n,typedSize(this));
  for(;k<size;k++)if(this[k]===search)return k;
  return -1
 }
 lastIndexOf(search){
  const n=typedValidate(this);
  if(n===0)return -1;
  let k=arguments.length>1?typedInteger(optionalArg(arguments,1)):n-1;
  if(k===-Infinity)return -1;
  k=k>=0?(k<n-1?k:n-1):n+k;
  const size=typedSize(this);
  for(;k>=0;k--)if(k<size&&this[k]===search)return k;
  return -1
 }
 join(separator){
  const n=typedValidate(this);
  if(typeof separator==='symbol')throw new TypeError('Cannot convert a Symbol value to a string');
  const sep=separator===undefined?',':String(separator);
  let out='';
  for(let k=0;k<n;k++){if(k>0)out+=sep;const v=this[k];if(v!==undefined)out+=v}
  return out
 }
 map(callback){
  const n=typedValidate(this),thisArg=optionalArg(arguments,1);
  typedCallable(callback);
  const out=typedSpeciesCreate(this,[n]);
  for(let k=0;k<n;k++)out[k]=callback.call(thisArg,this[k],k,this);
  return out
 }
 reverse(){
  const n=typedValidate(this);
  for(let i=0,j=n-1;i<j;i++,j--){const v=this[i];this[i]=this[j];this[j]=v}
  return this
 }
 set(source){
  typedRequire(this);
  const offset=typedInteger(optionalArg(arguments,1));
  if(offset<0)throw new RangeError('offset is out of bounds');
  const kind=typedKind(source);
  if(kind<12){
   const n=typedValidate(this),count=typedValidate(source);
   if(offset===Infinity||count+offset>n)throw new RangeError('offset is out of bounds');
   if(typedBig(kind)!==typedBig(typedKind(this)))throw new TypeError('Content types differ');
   if(count){
    if(kind!==typedKind(this)&&native('b:same',this,source))source=native('b:slice',source,typedSame(source,count),0,count);
    native('b:set',this,source,offset)
   }
   return
  }
  const n=typedValidate(this);
  if(source===undefined||source===null)throw new TypeError('Cannot convert '+source+' to object');
  const items=Object(source),count=typedToLength(items.length);
  if(offset===Infinity||count+offset>n)throw new RangeError('offset is out of bounds');
  for(let k=0;k<count;k++)this[offset+k]=items[k]
 }
 slice(start,end){
  const n=typedValidate(this),first=typedRelative(start,n),last=end===undefined?n:typedRelative(end,n);
  let count=last>first?last-first:0;
  const out=typedSpeciesCreate(this,[count]);
  if(count>0){
   const size=typedValidate(this),stop=last<size?last:size;
   count=stop>first?stop-first:0;
   if(typedKind(out)===typedKind(this)&&!native('b:same',this,out))native('b:slice',this,out,first,count);
   else for(let k=0;k<count;k++)out[k]=this[first+k]
  }
  return out
 }
 sort(compare){
  if(compare!==undefined)typedCallable(compare);
  const n=typedValidate(this),values=typedSorted(this,n,compare);
  for(let k=0;k<n;k++)this[k]=values[k];
  return this
 }
 subarray(start,end){
  typedRequire(this);
  const size=typedSize(this),kind=typedKind(this),width=typedWidths[kind];
  const buffer=native('b:owner',this);
  const first=typedRelative(start,size),offset=native('b:offset',this)+first*width;
  if(native('b:tracking',this)&&end===undefined)return typedSpeciesCreate(this,[buffer,offset]);
  const last=end===undefined?size:typedRelative(end,size);
  return typedSpeciesCreate(this,[buffer,offset,last>first?last-first:0])
 }
 toLocaleString(){
  const n=typedValidate(this);
  let out='';
  for(let k=0;k<n;k++){
   if(k>0)out+=',';
   const v=this[k];
   if(v!==undefined&&v!==null)out+=String(arguments.length?v.toLocaleString(optionalArg(arguments,0),optionalArg(arguments,1)):v.toLocaleString())
  }
  return out
 }
 toReversed(){
  const n=typedValidate(this),out=typedSame(this,n);
  for(let k=0;k<n;k++)out[k]=this[n-1-k];
  return out
 }
 toSorted(compare){
  if(compare!==undefined)typedCallable(compare);
  const n=typedValidate(this),out=typedSame(this,n),values=typedSorted(this,n,compare);
  for(let k=0;k<n;k++)out[k]=values[k];
  return out
 }
 with(index,value){
  const n=typedValidate(this),x=typedInteger(index),k=x>=0?x:n+x;
  value=typedCoerce(typedKind(this),value);
  if(!(k>=0&&k<typedSize(this)))throw new RangeError('Invalid typed array index');
  const out=typedSame(this,n);
  for(let i=0;i<n;i++)out[i]=i===k?value:this[i];
  return out
 }
 get buffer(){typedRequire(this);return native('b:owner',this)}
 get byteLength(){typedRequire(this);return typedSize(this)*typedWidths[typedKind(this)]}
 get byteOffset(){typedRequire(this);return native('b:inbounds',this)?native('b:offset',this):0}
 get [Symbol.toStringTag](){return native('b:tag',this)}
}
for(const key of ['every','some','find','findIndex','findLast','findLastIndex','forEach','reduce','reduceRight'])
 Object.defineProperty(TypedArray.prototype,key,{value:native('b:visit',key),writable:true,configurable:true});
Object.defineProperty(TypedArray.prototype,'length',{get:native('b:typedLength'),configurable:true});
Object.defineProperty(TypedArray.prototype,'toString',{value:Array.prototype.toString,writable:true,configurable:true});
Object.defineProperty(TypedArray.prototype,Symbol.iterator,{value:TypedArray.prototype.values,writable:true,configurable:true});
function defineTyped(name,kind){
 const width=typedWidths[kind];
 const C=class{constructor(source,offset,length){typedInit(this,kind,arguments)}};
 Object.defineProperty(C,'name',{value:name,configurable:true});
 Object.defineProperty(C,'BYTES_PER_ELEMENT',{value:width});
 Object.defineProperty(C.prototype,'BYTES_PER_ELEMENT',{value:width});
 native('b:ctor',C);
 Object.setPrototypeOf(C.prototype,TypedArray.prototype);
 Object.setPrototypeOf(C,TypedArray);
 return C
}
const Int8Array=defineTyped('Int8Array',0);
const Uint8Array=defineTyped('Uint8Array',1);
const Uint8ClampedArray=defineTyped('Uint8ClampedArray',2);
const Int16Array=defineTyped('Int16Array',3);
const Uint16Array=defineTyped('Uint16Array',4);
const Int32Array=defineTyped('Int32Array',5);
const Uint32Array=defineTyped('Uint32Array',6);
const Float32Array=defineTyped('Float32Array',7);
const Float64Array=defineTyped('Float64Array',8);
const BigInt64Array=defineTyped('BigInt64Array',9);
const BigUint64Array=defineTyped('BigUint64Array',10);
const Float16Array=defineTyped('Float16Array',11);
const typedDefaults=[Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array,BigInt64Array,BigUint64Array,Float16Array];
// Uint8Array base64 and hex (ECMA-262 23.3.2, 23.3.3).
const base64Digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const base64Values=new Int8Array(128).fill(-1);
for(let i=0;i<64;i++)base64Values[base64Digits.charCodeAt(i)]=i;
function base64Uint8(O){
 if(typedKind(O)!==1)throw new TypeError('Receiver is not a Uint8Array')
}
function base64Options(options){
 if(options===undefined)return undefined;
 if(options===null||typeof options!=='object'&&typeof options!=='function')throw new TypeError('Options must be an object');
 return options
}
function base64Alphabet(opts){
 const a=opts===undefined?undefined:opts.alphabet;
 if(a===undefined)return 'base64';
 if(a!=='base64'&&a!=='base64url')throw new TypeError('Invalid alphabet');
 return a
}
function base64LastChunk(opts){
 const h=opts===undefined?undefined:opts.lastChunkHandling;
 if(h===undefined)return 'loose';
 if(h!=='loose'&&h!=='strict'&&h!=='stop-before-partial')throw new TypeError('Invalid lastChunkHandling');
 return h
}
function base64Space(c){return c===9||c===10||c===12||c===13||c===32}
function base64Chunk(chunk,n,strict,bytes){
 const v=(chunk[0]<<18)|(chunk[1]<<12)|((n>2?chunk[2]:0)<<6)|(n>3?chunk[3]:0);
 const b0=v>>16&255,b1=v>>8&255,b2=v&255;
 if(n===2){if(strict&&b1!==0)return false;bytes[bytes.length]=b0}
 else if(n===3){if(strict&&b2!==0)return false;bytes[bytes.length]=b0;bytes[bytes.length]=b1}
 else{bytes[bytes.length]=b0;bytes[bytes.length]=b1;bytes[bytes.length]=b2}
 return true
}
function fromBase64(s,alphabet,last,max){
 const bytes=[],chunk=[0,0,0,0],length=s.length,url=alphabet==='base64url';
 let read=0,n=0,index=0;
 const fail=()=>({read,bytes,error:true});
 if(max===0)return {read:0,bytes,error:false};
 for(;;){
  while(index<length&&base64Space(s.charCodeAt(index)))index++;
  if(index===length){
   if(n>0){
    if(last==='stop-before-partial')return {read,bytes,error:false};
    if(last==='strict'||n===1)return fail();
    base64Chunk(chunk,n,false,bytes)
   }
   return {read:length,bytes,error:false}
  }
  let c=s.charCodeAt(index++);
  if(c===61){
   if(n<2)return fail();
   while(index<length&&base64Space(s.charCodeAt(index)))index++;
   if(n===2){
    if(index===length)return last==='stop-before-partial'?{read,bytes,error:false}:fail();
    if(s.charCodeAt(index)===61){index++;while(index<length&&base64Space(s.charCodeAt(index)))index++}
   }
   if(index<length)return fail();
   if(!base64Chunk(chunk,n,last==='strict',bytes))return fail();
   return {read:length,bytes,error:false}
  }
  if(url){if(c===43||c===47)return fail();if(c===45)c=43;else if(c===95)c=47}
  const v=c<128?base64Values[c]:-1;
  if(v<0)return fail();
  const remaining=max-bytes.length;
  if(remaining===1&&n===2||remaining===2&&n===3)return {read,bytes,error:false};
  chunk[n++]=v;
  if(n===4){
   base64Chunk(chunk,4,false,bytes);n=0;read=index;
   if(bytes.length===max)return {read,bytes,error:false}
  }
 }
}
function hexValue(c){return c>=48&&c<=57?c-48:c>=65&&c<=70?c-55:c>=97&&c<=102?c-87:-1}
function fromHex(s,max){
 const length=s.length,bytes=[];
 let read=0;
 if(length%2)return {read,bytes,error:true};
 while(read<length&&bytes.length<max){
  const hi=hexValue(s.charCodeAt(read)),lo=hexValue(s.charCodeAt(read+1));
  if(hi<0||lo<0)return {read,bytes,error:true};
  read+=2;bytes[bytes.length]=hi*16+lo
 }
 return {read,bytes,error:false}
}
function base64Bytes(bytes){const out=new Uint8Array(bytes.length);for(let i=0;i<bytes.length;i++)out[i]=bytes[i];return out}
const base64Methods={
 fromBase64(string){
  if(typeof string!=='string')throw new TypeError('Expected a string');
  const opts=base64Options(optionalArg(arguments,1)),alphabet=base64Alphabet(opts),last=base64LastChunk(opts);
  const r=fromBase64(string,alphabet,last,9007199254740991);
  if(r.error)throw new SyntaxError('Invalid base64 string');
  return base64Bytes(r.bytes)
 },
 fromHex(string){
  if(typeof string!=='string')throw new TypeError('Expected a string');
  const r=fromHex(string,9007199254740991);
  if(r.error)throw new SyntaxError('Invalid hex string');
  return base64Bytes(r.bytes)
 },
 toBase64(){
  base64Uint8(this);
  const opts=base64Options(optionalArg(arguments,0)),alphabet=base64Alphabet(opts),omit=!!(opts===undefined?undefined:opts.omitPadding);
  const n=typedValidate(this),digits=alphabet==='base64url'?base64Digits.slice(0,62)+'-_':base64Digits;
  let out='',i=0;
  for(;i+2<n;i+=3){const v=this[i]<<16|this[i+1]<<8|this[i+2];out+=digits[v>>18]+digits[v>>12&63]+digits[v>>6&63]+digits[v&63]}
  if(i+1===n){const v=this[i]<<16;out+=digits[v>>18]+digits[v>>12&63]+(omit?'':'==')}
  else if(i+2===n){const v=this[i]<<16|this[i+1]<<8;out+=digits[v>>18]+digits[v>>12&63]+digits[v>>6&63]+(omit?'':'=')}
  return out
 },
 toHex(){
  base64Uint8(this);
  const n=typedValidate(this);
  let out='';
  for(let i=0;i<n;i++){const b=this[i];out+=(b<16?'0':'')+b.toString(16)}
  return out
 },
 setFromBase64(string){
  base64Uint8(this);
  if(typeof string!=='string')throw new TypeError('Expected a string');
  const opts=base64Options(optionalArg(arguments,1)),alphabet=base64Alphabet(opts),last=base64LastChunk(opts);
  const n=typedValidate(this),r=fromBase64(string,alphabet,last,n);
  for(let i=0;i<r.bytes.length;i++)this[i]=r.bytes[i];
  if(r.error)throw new SyntaxError('Invalid base64 string');
  return {read:r.read,written:r.bytes.length}
 },
 setFromHex(string){
  base64Uint8(this);
  if(typeof string!=='string')throw new TypeError('Expected a string');
  const n=typedValidate(this),r=fromHex(string,n);
  for(let i=0;i<r.bytes.length;i++)this[i]=r.bytes[i];
  if(r.error)throw new SyntaxError('Invalid hex string');
  return {read:r.read,written:r.bytes.length}
 }
};
for(const key of ['fromBase64','fromHex'])Object.defineProperty(Uint8Array,key,{value:base64Methods[key],writable:true,configurable:true});
for(const key of ['toBase64','toHex','setFromBase64','setFromHex'])Object.defineProperty(Uint8Array.prototype,key,{value:base64Methods[key],writable:true,configurable:true});
for(const C of typedDefaults)Object.defineProperty(globalThis,C.name,{value:C,writable:true,configurable:true});
class Buffer{
 constructor(source,offset,size){bytesInit(this,source,offset,size,true)}
 static from(source,offset,size){
  if(typeof source==='number'||source===null||source===undefined)byteError(TypeError,'ERR_INVALID_ARG_TYPE','Expected a string or byte source');
  return new Buffer(source,offset,size)
 }
 static alloc(n,fill,enc){const out=new Buffer(byteCheck(n,268435456));if(fill!==undefined)out.fill(fill,0,n,enc);return out}
 static allocUnsafe(n){return Buffer.alloc(n)}
 static allocUnsafeSlow(n){return Buffer.alloc(n)}
 static of(...items){return new Buffer(items)}
 static isBuffer(x){return native('b:buffer',x)}
 static isEncoding(x){return typeof x==='string'&&x.length>0&&native('b:codec',x)}
 static byteLength(x,enc){return native('b:length',x,enc)}
 static compare(a,b){return native('b:compare',a,b)}
 static concat(list,n){
  if(n===undefined){n=0;for(const item of list)n+=item.length}
  const out=Buffer.alloc(n);let i=0;
  for(const item of list){i+=native('b:copy',item,out,i);if(i>=n)break}
  return out
 }
 equals(other){return Buffer.compare(this,other)===0}
 compare(other,ts,te,ss,se){return Buffer.compare(this.subarray(ss,se),other.subarray(ts,te))}
 slice(start,end){return this.subarray(start,end)}
 copy(target,offset=0,start=0,end=this.length){return native('b:copy',this,target,offset,start,end)}
 fill(x,start=0,end=this.length,enc){
  if(typeof start==='string'){enc=start;start=0;end=this.length}
  if(typeof end==='string'){enc=end;end=this.length}
  if(typeof x==='string')x=x.length?Buffer.from(x,enc):0;
  return native('b:fill',this,x,start,end)
 }
 toString(enc='utf8',start=0,end=this.length){
  const n=this.length,first=byteClamp(start,n,false),last=byteClamp(end,n,false);
  if(last<=first)return '';
  return native('b:decode',this,String(enc),first,last)
 }
 write(s,offset=0,count,enc){
  if(typeof s!=='string')byteError(TypeError,'ERR_INVALID_ARG_TYPE','Expected a string');
  const n=this.length;
  if(typeof offset==='string'){enc=offset;offset=0}
  if(typeof count==='string'){enc=count;count=undefined}
  byteCheck(offset,n);
  if(count===undefined)count=n-offset;else byteCheck(count,n);
  if(count>n-offset)count=n-offset;
  return native('b:write',this,s,offset,count,enc===undefined?'utf8':String(enc))
 }
 toJSON(){return {type:'Buffer',data:Array.from(this)}}
}
Object.setPrototypeOf(Buffer.prototype,Uint8Array.prototype);
Object.setPrototypeOf(Buffer,Uint8Array);
function dataRequire(O){if(native('b:kind',O)!==12)throw new TypeError('Receiver is not a DataView')}
function dataGet(view,index,little,code){
 dataRequire(view);
 const i=typedToIndex(index);little=!!little;
 if(!native('b:inbounds',view))throw new TypeError('DataView is out of bounds');
 return native('b:get',view,i,code,little)
}
function dataSet(view,index,value,little,code){
 dataRequire(view);
 const i=typedToIndex(index);
 value=code===25||code===26?typedCoerce(9,value):+value;little=!!little;
 if(!native('b:inbounds',view))throw new TypeError('DataView is out of bounds');
 native('b:put',view,i,code,little,value,true)
}
class DataView{
 constructor(buffer){
  const kind=native('b:kind',buffer);
  if(kind!==13&&kind!==14)throw new TypeError('First argument to DataView constructor must be an ArrayBuffer');
  const offset=typedToIndex(optionalArg(arguments,1)),length=optionalArg(arguments,2);
  if(native('b:detached',buffer))throw new TypeError('ArrayBuffer is detached');
  const total=native('b:bytes',buffer);
  if(offset>total)throw new RangeError('Start offset '+offset+' is outside the bounds of the buffer');
  let size;
  if(length===undefined){if(!native('b:resizable',buffer))size=total-offset}
  else{size=typedToIndex(length);if(offset+size>total)throw new RangeError('Invalid DataView length '+size)}
  native('b:typed',this,buffer,offset,size,12)
 }
 get buffer(){dataRequire(this);return native('b:owner',this)}
 get byteLength(){dataRequire(this);if(!native('b:inbounds',this))throw new TypeError('DataView is out of bounds');return native('b:bytes',this)}
 get byteOffset(){dataRequire(this);if(!native('b:inbounds',this))throw new TypeError('DataView is out of bounds');return native('b:offset',this)}
 getInt8(byteOffset){return dataGet(this,byteOffset,false,9)}
 setInt8(byteOffset,value){dataSet(this,byteOffset,value,false,9)}
 getUint8(byteOffset){return dataGet(this,byteOffset,false,1)}
 setUint8(byteOffset,value){dataSet(this,byteOffset,value,false,1)}
 getInt16(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),10)}
 setInt16(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),10)}
 getUint16(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),2)}
 setUint16(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),2)}
 getInt32(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),12)}
 setInt32(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),12)}
 getUint32(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),4)}
 setUint32(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),4)}
 getFloat16(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),27)}
 setFloat16(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),27)}
 getFloat32(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),20)}
 setFloat32(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),20)}
 getFloat64(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),24)}
 setFloat64(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),24)}
 getBigInt64(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),25)}
 setBigInt64(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),25)}
 getBigUint64(byteOffset){return dataGet(this,byteOffset,optionalArg(arguments,1),26)}
 setBigUint64(byteOffset,value){dataSet(this,byteOffset,value,optionalArg(arguments,2),26)}
}
Object.defineProperty(DataView.prototype,Symbol.toStringTag,{value:'DataView',configurable:true});
function numberAccess(name,jsName,code){
 const get='get'+jsName,set='set'+jsName;
 function accessor(suffix,little){
  const read='read'+name+suffix,write='write'+name+suffix;
  Buffer.prototype[read]=function(offset=0){return native('b:get',this,byteCheck(offset,this.length),code,little)};
  Buffer.prototype[write]=function(v,offset=0){return native('b:put',this,byteCheck(offset,this.length),code,little,Number(v),false)};
  if(name.startsWith('UInt')){
   Buffer.prototype['read'+jsName+suffix]=Buffer.prototype[read];
   Buffer.prototype['write'+jsName+suffix]=Buffer.prototype[write]
  }
 }
 if(code===1||code===9)accessor('',true);
 else{accessor('LE',true);accessor('BE',false)}
}
numberAccess('UInt8','Uint8',1);
numberAccess('UInt16','Uint16',2);
numberAccess('UInt32','Uint32',4);
numberAccess('Int8','Int8',9);
numberAccess('Int16','Int16',10);
numberAccess('Int32','Int32',12);
numberAccess('Float','Float32',20);
numberAccess('Double','Float64',24);
function wideAccess(name,code){
 function access(suffix,little){
  Buffer.prototype['read'+name+suffix]=function(offset=0){return native('b:get',this,byteCheck(offset,this.length),code,little)};
  Buffer.prototype['write'+name+suffix]=function(v,offset=0){return native('b:put',this,byteCheck(offset,this.length),code,little,v,false)}
 }
 access('LE',true);access('BE',false)
}
wideAccess('BigInt64',25);
wideAccess('BigUint64',26);
Buffer.prototype.readBigUInt64LE=Buffer.prototype.readBigUint64LE;
Buffer.prototype.readBigUInt64BE=Buffer.prototype.readBigUint64BE;
Buffer.prototype.writeBigUInt64LE=Buffer.prototype.writeBigUint64LE;
Buffer.prototype.writeBigUInt64BE=Buffer.prototype.writeBigUint64BE;
function variableAccess(name,little,signed){
 Buffer.prototype['read'+name]=function(offset,width){return native('b:get',this,byteCheck(offset,this.length),byteCheck(width,6)+signed,little)};
 Buffer.prototype['write'+name]=function(v,offset,width){return native('b:put',this,byteCheck(offset,this.length),byteCheck(width,6)+signed,little,Number(v),false)}
}
variableAccess('UIntLE',true,0);
variableAccess('UIntBE',false,0);
variableAccess('IntLE',true,8);
variableAccess('IntBE',false,8);
function findBytes(view,x,start,enc,back){
 if(typeof start==='string'){enc=start;start=undefined}
 if(start===undefined)start=back?view.length:0;
 if(typeof x==='string')x=Buffer.from(x,enc);
 if(typeof x==='number')x=Buffer.of(x);
 if(back&&start < -view.length && x.length)return -1;
 return native('b:find',view,x,byteClamp(start,view.length,true),back)
}
Buffer.prototype.indexOf=function(x,start,enc){return findBytes(this,x,start,enc,false)};
Buffer.prototype.lastIndexOf=function(x,start,enc){return findBytes(this,x,start,enc,true)};
Buffer.prototype.includes=function(x,start,enc){return this.indexOf(x,start,enc)>=0};
Object.defineProperty(globalThis,'DataView',{value:DataView,writable:true,configurable:true});
const isUtf8=input=>native('b:utf8',input);
const isAscii=input=>native('b:ascii',input);
const atob=s=>Buffer.from(s,'base64').toString('latin1');
const btoa=s=>Buffer.from(s,'latin1').toString('base64');
class TextEncoder{
 constructor(){this.encoding='utf-8'}
 encode(s=''){const b=Buffer.from(String(s),'utf8');return new Uint8Array(b.buffer,b.byteOffset,b.length)}
 encodeInto(source,target){
  if(!ArrayBuffer.isView(target))byteError(TypeError,'ERR_INVALID_ARG_TYPE','Expected a byte view');
  const written=native('b:write',target,String(source),0,target.length,'utf8');
  return {read:native('b:decode',target,'utf8',0,written).length,written}
 }
 [Symbol.for('nodejs.util.inspect.custom')](depth,opts,inspect){
  if(typeof depth==='number'&&depth<0)return this;
  const obj={__proto__:{constructor:this.constructor||TextEncoder}};
  obj.encoding=this.encoding;
  return inspect(obj,opts)
 }
}
class TextDecoder{
 constructor(enc='utf-8',options={}){
  this.encoding=String(enc).toLowerCase();
  if(this.encoding==='utf8')this.encoding='utf-8';
  if(this.encoding==='utf16le')this.encoding='utf-16le';
  if(this.encoding!=='utf-8'&&this.encoding!=='utf-16le')byteError(RangeError,'ERR_ENCODING_NOT_SUPPORTED','Unsupported encoding');
  this.fatal=!!options.fatal;this.ignoreBOM=!!options.ignoreBOM;this.pending=null;this.seen=false
 }
 decode(input,opts={}){
  const utf=this.encoding==='utf-8';
  let view=input===undefined?Buffer.alloc(0):ArrayBuffer.isView(input)?Buffer.from(input.buffer,input.byteOffset,input.byteLength):Buffer.from(input);
  if(this.pending){view=Buffer.concat([this.pending,view]);this.pending=null}
  if(opts.stream&&view.length){
   let end=view.length;
   if(utf){
    let i=end-1;
    while(i>0&&end-i<4&&(view[i]&192)===128)i--;
    const lead=view[i],width=lead<194?1:lead<224?2:lead<240?3:lead<245?4:1;
    const second=view[i+1];
    if(end-i<width&&!(lead===224&&second<160||lead===237&&second>=160||lead===240&&second<144||lead===244&&second>=144))end=i
   }else{
    end-=end%2;
    if(end>=2&&(view[end-1]&252)===216)end-=2
   }
   if(end<view.length){this.pending=Buffer.from(view.subarray(end));view=view.subarray(0,end)}
  }
  if(utf&&this.fatal&&!isUtf8(view))byteError(TypeError,'ERR_ENCODING_INVALID_ENCODED_DATA','Invalid encoded data');
  const s=native('b:decode',view,this.encoding),bom=!this.seen&&!this.ignoreBOM&&s.charCodeAt(0)===65279;
  this.seen=!!opts.stream&&(this.seen||s.length>0);
  return bom?s.slice(1):s
 }
 [Symbol.for('nodejs.util.inspect.custom')](depth,opts,inspect){
  if(typeof depth==='number'&&depth<0)return this;
  const constructor=this.constructor||TextDecoder;
  const obj={__proto__:{constructor}};
  obj.encoding=this.encoding;obj.fatal=this.fatal;obj.ignoreBOM=this.ignoreBOM;
  return constructor.name+' '+inspect(obj)
 }
}
Object.defineProperty(globalThis,'ArrayBuffer',{value:ArrayBuffer,writable:true,configurable:true});
Object.defineProperty(globalThis,'SharedArrayBuffer',{value:SharedArrayBuffer,writable:true,configurable:true});
globalThis.Buffer=Buffer;
globalThis.TextEncoder=TextEncoder;
globalThis.TextDecoder=TextDecoder;
globalThis.atob=atob;
globalThis.btoa=btoa;
const buffer={Buffer,isUtf8,isAscii,atob,btoa,kMaxLength:268435456};
