// Generic Array.prototype methods (ECMA-262 23.1.3) for receivers that are
// not arrays, plus Array.fromAsync. Arrays keep the native fast paths; the
// VM calls __silkArrayGeneric for array-likes, primitives and proxies.
(()=>{
'use strict';
const MAX=9007199254740991;
const reflectApply=Reflect.apply,reflectConstruct=Reflect.construct,reflectSet=Reflect.set;
const reflectDelete=Reflect.deleteProperty,defineProperty=Object.defineProperty,isArray=Array.isArray;
// The %Array% of the calling method's realm, and those of the other realms.
let realmArray=Array,otherArrays;
const optionalArg=(args,i)=>i<args.length?args[i]:undefined;
const toObject=v=>{if(v===undefined||v===null)throw new TypeError('Cannot convert '+v+' to object');return Object(v)};
const toInteger=v=>{v=+v;return v!==v?0:Math.trunc(v)+0};
const toLength=v=>{const x=toInteger(v);return x<=0?0:x>MAX?MAX:x};
const lengthOf=O=>toLength(O.length);
const relative=(v,n)=>{const x=toInteger(v);return x<0?(x+n<0?0:x+n):x>n?n:x};
const callable=f=>{if(typeof f!=='function')throw new TypeError(String(f)+' is not a function')};
const isConstructor=f=>{if(typeof f!=='function')return false;try{reflectConstruct(String,[],f);return true}catch(e){return false}};
const ownDescriptor=Object.getOwnPropertyDescriptor;
// Function length and name are virtual in the VM; check them explicitly.
const put=(O,k,v)=>{
 if(typeof O==='function'){const d=ownDescriptor(O,k);if(d&&!d.writable&&!d.get&&!d.set)throw new TypeError('Cannot assign to read only property '+String(k))}
 if(!reflectSet(O,k,v))throw new TypeError('Cannot assign to property '+String(k))
};
const remove=(O,k)=>{if(!reflectDelete(O,k))throw new TypeError('Cannot delete property '+String(k))};
const create=(A,k,v)=>{defineProperty(A,k,{value:v,writable:true,enumerable:true,configurable:true})};
function arrayCreate(n){if(n>4294967295)throw new RangeError('Invalid array length');return new realmArray(n)}
function speciesCreate(O,n){
 if(!isArray(O))return arrayCreate(n);
 let C=O.constructor;
 // Another realm's %Array% is replaced by this realm's default.
 if(otherArrays!==undefined)for(let i=0;i<otherArrays.length;i++)if(C===otherArrays[i])C=undefined;
 if(C!==null&&(typeof C==='object'||typeof C==='function')){C=C[Symbol.species];if(C===null)C=undefined}
 if(C===undefined)return arrayCreate(n);
 if(!isConstructor(C))throw new TypeError('Symbol.species is not a constructor');
 return reflectConstruct(C,[n])
}
function spreadable(E){
 if(E===null||typeof E!=='object'&&typeof E!=='function')return false;
 const s=E[Symbol.isConcatSpreadable];
 return s!==undefined?!!s:isArray(E)
}
function flatten(target,source,sourceLen,start,depth,mapper,thisArg){
 let t=start;
 for(let s=0;s<sourceLen;s++){
  if(!(s in source))continue;
  let e=source[s];
  if(mapper!==undefined)e=reflectApply(mapper,thisArg,[e,s,source]);
  if(depth>0&&isArray(e))t=flatten(target,e,lengthOf(e),t,depth===Infinity?Infinity:depth-1);
  else{if(t>=MAX)throw new TypeError('Array too long');create(target,t,e);t++}
 }
 return t
}
function visit(O,len,cb,thisArg,from,step,holes){
 for(let k=from;k>=0&&k<len;k+=step){
  if(holes&&!(k in O))continue;
  const v=O[k];
  if(reflectApply(cb,thisArg,[v,k,O]))return [k,v]
 }
 return undefined
}
const generic={
 concat(){
  const O=toObject(this),A=speciesCreate(O,0);let n=0;
  for(let i=-1;i<arguments.length;i++){
   const E=i<0?O:arguments[i];
   if(spreadable(E)){
    const len=lengthOf(E);
    if(n+len>MAX)throw new TypeError('Array too long');
    for(let k=0;k<len;k++,n++)if(k in E)create(A,n,E[k])
   }else{if(n>=MAX)throw new TypeError('Array too long');create(A,n++,E)}
  }
  put(A,'length',n);return A
 },
 copyWithin(target,start){
  const O=toObject(this),len=lengthOf(O),end=optionalArg(arguments,2);
  let to=relative(target,len),from=relative(start,len);
  const last=end===undefined?len:relative(end,len);
  let count=Math.min(last-from,len-to),dir=1;
  if(from<to&&to<from+count){dir=-1;from+=count-1;to+=count-1}
  for(;count>0;count--,from+=dir,to+=dir){if(from in O)put(O,to,O[from]);else remove(O,to)}
  return O
 },
 every(cb){const O=toObject(this),len=lengthOf(O);callable(cb);for(let k=0;k<len;k++)if(k in O&&!reflectApply(cb,optionalArg(arguments,1),[O[k],k,O]))return false;return true},
 some(cb){const O=toObject(this),len=lengthOf(O);callable(cb);for(let k=0;k<len;k++)if(k in O&&reflectApply(cb,optionalArg(arguments,1),[O[k],k,O]))return true;return false},
 forEach(cb){const O=toObject(this),len=lengthOf(O);callable(cb);for(let k=0;k<len;k++)if(k in O)reflectApply(cb,optionalArg(arguments,1),[O[k],k,O])},
 map(cb){
  const O=toObject(this),len=lengthOf(O);callable(cb);
  const A=speciesCreate(O,len);
  for(let k=0;k<len;k++)if(k in O)create(A,k,reflectApply(cb,optionalArg(arguments,1),[O[k],k,O]));
  return A
 },
 filter(cb){
  const O=toObject(this),len=lengthOf(O);callable(cb);
  const A=speciesCreate(O,0);let to=0;
  for(let k=0;k<len;k++)if(k in O){const v=O[k];if(reflectApply(cb,optionalArg(arguments,1),[v,k,O]))create(A,to++,v)}
  return A
 },
 find(cb){const O=toObject(this),len=lengthOf(O);callable(cb);const r=visit(O,len,cb,optionalArg(arguments,1),0,1,false);return r&&r[1]},
 findIndex(cb){const O=toObject(this),len=lengthOf(O);callable(cb);const r=visit(O,len,cb,optionalArg(arguments,1),0,1,false);return r?r[0]:-1},
 findLast(cb){const O=toObject(this),len=lengthOf(O);callable(cb);const r=visit(O,len,cb,optionalArg(arguments,1),len-1,-1,false);return r&&r[1]},
 findLastIndex(cb){const O=toObject(this),len=lengthOf(O);callable(cb);const r=visit(O,len,cb,optionalArg(arguments,1),len-1,-1,false);return r?r[0]:-1},
 fill(value){
  const O=toObject(this),len=lengthOf(O),end=optionalArg(arguments,2);
  let k=relative(optionalArg(arguments,1),len);const last=end===undefined?len:relative(end,len);
  for(;k<last;k++)put(O,k,value);
  return O
 },
 flat(){
  const O=toObject(this),len=lengthOf(O),d=optionalArg(arguments,0);
  let depth=1;if(d!==undefined){depth=toInteger(d);if(depth<0)depth=0}
  const A=speciesCreate(O,0);flatten(A,O,len,0,depth);return A
 },
 flatMap(mapper){
  const O=toObject(this),len=lengthOf(O);callable(mapper);
  const A=speciesCreate(O,0);flatten(A,O,len,0,1,mapper,optionalArg(arguments,1));return A
 },
 includes(search){
  const O=toObject(this),len=lengthOf(O);
  if(len===0)return false;
  let k=toInteger(optionalArg(arguments,1));
  if(k===Infinity)return false;
  if(k<0){k+=len;if(k<0)k=0}
  for(;k<len;k++){const v=O[k];if(v===search||v!==v&&search!==search)return true}
  return false
 },
 indexOf(search){
  const O=toObject(this),len=lengthOf(O);
  if(len===0)return -1;
  let k=toInteger(optionalArg(arguments,1));
  if(k===Infinity)return -1;
  if(k<0){k+=len;if(k<0)k=0}
  for(;k<len;k++)if(k in O&&O[k]===search)return k;
  return -1
 },
 lastIndexOf(search){
  const O=toObject(this),len=lengthOf(O);
  if(len===0)return -1;
  let k=arguments.length>1?toInteger(optionalArg(arguments,1)):len-1;
  if(k===-Infinity)return -1;
  k=k>=0?(k<len-1?k:len-1):len+k;
  for(;k>=0;k--)if(k in O&&O[k]===search)return k;
  return -1
 },
 join(separator){
  const O=toObject(this),len=lengthOf(O),sep=separator===undefined?',':`${separator}`;
  let out='';
  for(let k=0;k<len;k++){if(k>0)out+=sep;const e=O[k];if(e!==undefined&&e!==null)out+=`${e}`}
  return out
 },
 pop(){
  const O=toObject(this),len=lengthOf(O);
  if(len===0){put(O,'length',0);return undefined}
  const i=len-1,e=O[i];remove(O,i);put(O,'length',i);return e
 },
 push(){
  const O=toObject(this);let len=lengthOf(O);const n=arguments.length;
  if(len+n>MAX)throw new TypeError('Array too long');
  for(let i=0;i<n;i++)put(O,len++,arguments[i]);
  put(O,'length',len);return len
 },
 reduce(cb){
  const O=toObject(this),len=lengthOf(O);callable(cb);
  let k=0,acc;
  if(arguments.length>1)acc=optionalArg(arguments,1);
  else{for(;k<len&&!(k in O);k++);if(k>=len)throw new TypeError('Reduce of empty array with no initial value');acc=O[k++]}
  for(;k<len;k++)if(k in O)acc=reflectApply(cb,undefined,[acc,O[k],k,O]);
  return acc
 },
 reduceRight(cb){
  const O=toObject(this),len=lengthOf(O);callable(cb);
  let k=len-1,acc;
  if(arguments.length>1)acc=optionalArg(arguments,1);
  else{for(;k>=0&&!(k in O);k--);if(k<0)throw new TypeError('Reduce of empty array with no initial value');acc=O[k--]}
  for(;k>=0;k--)if(k in O)acc=reflectApply(cb,undefined,[acc,O[k],k,O]);
  return acc
 },
 reverse(){
  const O=toObject(this),len=lengthOf(O),middle=Math.floor(len/2);
  for(let lo=0;lo!==middle;lo++){
   const hi=len-lo-1,hasLo=lo in O,loV=hasLo?O[lo]:undefined,hasHi=hi in O,hiV=hasHi?O[hi]:undefined;
   if(hasLo&&hasHi){put(O,lo,hiV);put(O,hi,loV)}
   else if(hasHi){put(O,lo,hiV);remove(O,hi)}
   else if(hasLo){remove(O,lo);put(O,hi,loV)}
  }
  return O
 },
 shift(){
  const O=toObject(this),len=lengthOf(O);
  if(len===0){put(O,'length',0);return undefined}
  const first=O[0];
  for(let k=1;k<len;k++){if(k in O)put(O,k-1,O[k]);else remove(O,k-1)}
  remove(O,len-1);put(O,'length',len-1);return first
 },
 splice(start,deleteCount){
  const O=toObject(this),len=lengthOf(O),at=relative(start,len),items=arguments.length>2?arguments.length-2:0;
  let del;
  if(arguments.length===0)del=0;
  else if(arguments.length===1)del=len-at;
  else{del=toInteger(deleteCount);del=del<0?0:del>len-at?len-at:del}
  if(len+items-del>MAX)throw new TypeError('Array too long');
  const A=speciesCreate(O,del);
  for(let k=0;k<del;k++){const from=at+k;if(from in O)create(A,k,O[from])}
  put(A,'length',del);
  if(items<del){
   for(let k=at;k<len-del;k++){const from=k+del,to=k+items;if(from in O)put(O,to,O[from]);else remove(O,to)}
   for(let k=len;k>len-del+items;k--)remove(O,k-1)
  }else if(items>del){
   for(let k=len-del;k>at;k--){const from=k+del-1,to=k+items-1;if(from in O)put(O,to,O[from]);else remove(O,to)}
  }
  for(let i=0;i<items;i++)put(O,at+i,arguments[i+2]);
  put(O,'length',len-del+items);return A
 },
 unshift(){
  const O=toObject(this),len=lengthOf(O),n=arguments.length;
  if(n>0){
   if(len+n>MAX)throw new TypeError('Array too long');
   for(let k=len;k>0;k--){const from=k-1,to=k+n-1;if(from in O)put(O,to,O[from]);else remove(O,to)}
   for(let j=0;j<n;j++)put(O,j,arguments[j])
  }
  put(O,'length',len+n);return len+n
 }
};
// Array.from and Array.of with a constructor other than %Array% as this.
generic.from=function(items){
 const C=this,mapper=optionalArg(arguments,1),thisArg=optionalArg(arguments,2);
 if(mapper!==undefined)callable(mapper);
 const method=items===undefined||items===null?undefined:items[Symbol.iterator];
 if(method!==undefined&&method!==null){
  callable(method);
  const A=isConstructor(C)?reflectConstruct(C,[]):arrayCreate(0);
  const it=reflectApply(method,items,[]);
  if(it===null||typeof it!=='object'&&typeof it!=='function')throw new TypeError('Result of the iterator method is not an object');
  const next=it.next;
  for(let k=0;;k++){
   const r=reflectApply(next,it,[]);
   if(r===null||typeof r!=='object'&&typeof r!=='function')throw new TypeError('Iterator result is not an object');
   if(r.done){put(A,'length',k);return A}
   let v=r.value;
   try{
    if(k>=MAX)throw new TypeError('Array too long');
    if(mapper!==undefined)v=reflectApply(mapper,thisArg,[v,k]);
    create(A,k,v)
   }catch(e){const ret=it.return;if(ret!==undefined&&ret!==null)try{reflectApply(ret,it,[])}catch(_){}throw e}
  }
 }
 const O=toObject(items),len=lengthOf(O);
 const A=isConstructor(C)?reflectConstruct(C,[len]):arrayCreate(len);
 for(let k=0;k<len;k++){
  let v=O[k];
  if(mapper!==undefined)v=reflectApply(mapper,thisArg,[v,k]);
  create(A,k,v)
 }
 put(A,'length',len);return A
};
generic.of=function(){
 const len=arguments.length,C=this;
 const A=isConstructor(C)?reflectConstruct(C,[len]):arrayCreate(len);
 for(let k=0;k<len;k++)create(A,k,arguments[k]);
 put(A,'length',len);return A
};
defineProperty(globalThis,'__silkArrayGeneric',{value:(name,receiver,args,current,others)=>{
 if(current===undefined)return reflectApply(generic[name],receiver,args);
 const priorArray=realmArray,priorOthers=otherArrays;
 realmArray=current;otherArrays=others;
 try{return reflectApply(generic[name],receiver,args)}finally{realmArray=priorArray;otherArrays=priorOthers}
}});
async function closeAsync(it){const ret=it.return;if(ret!==undefined&&ret!==null)await reflectApply(ret,it,[])}
const statics={
 fromAsync(items){return fromAsync(this,items,optionalArg(arguments,1),optionalArg(arguments,2))}
};
async function fromAsync(C,items,mapper,thisArg){{
  if(mapper!==undefined)callable(mapper);
  let method=items===undefined||items===null?undefined:items[Symbol.asyncIterator],sync=false;
  if(method===undefined||method===null){method=items===undefined||items===null?undefined:items[Symbol.iterator];sync=true}
  if(method!==undefined&&method!==null){
   callable(method);
   const A=isConstructor(C)?reflectConstruct(C,[]):arrayCreate(0);
   const it=reflectApply(method,items,[]);
   if(it===null||typeof it!=='object'&&typeof it!=='function')throw new TypeError('Result of the iterator method is not an object');
   const next=it.next;
   for(let k=0;;k++){
    if(k>=MAX){const e=new TypeError('Array too long');await closeAsync(it);throw e}
    let r=reflectApply(next,it,[]);
    if(!sync)r=await r;
    if(r===null||typeof r!=='object'&&typeof r!=='function')throw new TypeError('Iterator result is not an object');
    if(r.done){put(A,'length',k);return A}
    let v=r.value;
    if(sync){try{v=await v}catch(e){await closeAsync(it).catch(()=>{});throw e}}
    try{
     if(mapper!==undefined)v=await reflectApply(mapper,thisArg,[v,k]);
     create(A,k,v)
    }catch(e){
     if(sync){const ret=it.return;if(ret!==undefined&&ret!==null)try{reflectApply(ret,it,[])}catch(_){}}
     else await closeAsync(it).catch(()=>{});
     throw e
    }
   }
  }
  const O=toObject(items),len=lengthOf(O);
  const A=isConstructor(C)?reflectConstruct(C,[len]):arrayCreate(len);
  for(let k=0;k<len;k++){
   let v=await O[k];
   if(mapper!==undefined)v=await reflectApply(mapper,thisArg,[v,k]);
   create(A,k,v)
  }
  put(A,'length',len);return A
 }
}
defineProperty(Array,'fromAsync',{value:statics.fromAsync,writable:true,configurable:true});
})();
