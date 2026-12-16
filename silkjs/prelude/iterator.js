// Iterator, its helpers and the sequencing, chunking and joint-iteration
// methods. Semantics follow ECMA-262 and the pinned SilkJS intrinsics
// (js_iterator_intrinsics*.silk). The code keeps its own references to the
// intrinsics it calls, so later changes to globals do not affect it.
(function(){
const apply=Reflect.apply,ownKeys=Reflect.ownKeys,getOwn=Reflect.getOwnPropertyDescriptor;
const define=Object.defineProperty,create=Object.create,same=Object.is;
const isPrototypeOf=Object.prototype.isPrototypeOf;
const iteratorSymbol=Symbol.iterator,TypeErr=TypeError,RangeErr=RangeError,Str=String;
const floor=Math.floor,MAX=9007199254740991;
const DONE={};
const proto=Object.getPrototypeOf(Object.getPrototypeOf([][iteratorSymbol]()));
function isObject(v){return (typeof v==='object'&&v!==null)||typeof v==='function'}
function callable(v){return typeof v==='function'}
function method(o,key){const f=o[key];if(f===undefined||f===null)return undefined;if(!callable(f))throw new TypeErr('not a function');return f}
function result(value,done){return {value,done}}
function direct(o){return {iterator:o,next:o.next,done:false}}
function step(r){
  let item;
  try{
    item=apply(r.next,r.iterator,[]);
    if(!isObject(item))throw new TypeErr('iterator result is not an object');
    if(item.done){r.done=true;return DONE}
    return item.value
  }catch(e){r.done=true;throw e}
}
// IteratorClose with a normal completion.
function close(r){
  const f=method(r.iterator,'return');
  if(f===undefined)return;
  if(!isObject(apply(f,r.iterator,[])))throw new TypeErr('iterator result is not an object')
}
// IteratorClose with a throw completion: the original error wins.
function closeQuiet(r){try{const f=r.iterator.return;if(f!==undefined&&f!==null)apply(f,r.iterator,[])}catch(e){}}
function closeAll(list,failed,error){
  for(let i=list.length-1;i>=0;i--){
    const r=list[i];
    if(r===null)continue;
    if(failed)closeQuiet(r);
    else try{close(r)}catch(e){failed=true;error=e}
  }
  if(failed)throw error
}
function flattenable(value,strings){
  if(!isObject(value)&&!(strings&&typeof value==='string'))throw new TypeErr('not an object');
  const f=method(value,iteratorSymbol);
  let iterator=value;
  if(f!==undefined)iterator=apply(f,value,[]);
  if(!isObject(iterator))throw new TypeErr('not an object');
  return direct(iterator)
}
function named(fn,name){define(fn,'name',{value:name,configurable:true});return fn}
function hide(target,key,value){define(target,key,{value,writable:true,enumerable:false,configurable:true})}

// One helper object. `run` produces the next value or DONE, `stop` closes
// the underlying iterators after a yield and `early` before the first step.
class Helper {
  #state=0;#run;#stop;#early;
  constructor(run,stop,early){this.#run=run;this.#stop=stop;this.#early=early}
  next(){
    if(!isObject(this)||!(#state in this))throw new TypeErr('not an iterator helper');
    const state=this.#state;
    if(state===2)throw new TypeErr('iterator helper is already running');
    if(state===3)return result(undefined,true);
    this.#state=2;
    let value;
    try{value=this.#run()}catch(e){this.#state=3;throw e}
    if(value===DONE){this.#state=3;return result(undefined,true)}
    this.#state=1;
    return result(value,false)
  }
  return(){
    if(!isObject(this)||!(#state in this))throw new TypeErr('not an iterator helper');
    const state=this.#state;
    if(state===2)throw new TypeErr('iterator helper is already running');
    if(state===3)return result(undefined,true);
    // A helper that never started is complete before its sources close.
    this.#state=state===0?3:2;
    try{if(state===0)this.#early();else this.#stop()}finally{this.#state=3}
    return result(undefined,true)
  }
}
const helperProto=Helper.prototype;
delete helperProto.constructor;
Object.setPrototypeOf(helperProto,proto);
define(helperProto,Symbol.toStringTag,{value:'Iterator Helper',configurable:true});
function helper(run,stop,early){return new Helper(run,stop,early===undefined?stop:early)}

class Wrap {
  #record;
  constructor(record){this.#record=record}
  next(){
    if(!isObject(this)||!(#record in this))throw new TypeErr('not a wrapped iterator');
    const r=this.#record;
    return apply(r.next,r.iterator,[])
  }
  return(){
    if(!isObject(this)||!(#record in this))throw new TypeErr('not a wrapped iterator');
    const iterator=this.#record.iterator,f=method(iterator,'return');
    if(f===undefined)return result(undefined,true);
    return apply(f,iterator,[])
  }
}
delete Wrap.prototype.constructor;
Object.setPrototypeOf(Wrap.prototype,proto);

function Iterator(){
  if(new.target===undefined||new.target===Iterator)throw new TypeErr('Iterator is an abstract class')
}
define(Iterator,'prototype',{value:proto,writable:false,enumerable:false,configurable:false});

// Validate `this` and the callback, closing the receiver when the callback
// is unusable.
function receiver(self){if(!isObject(self))throw new TypeErr('not an object');return self}
function callback(self,fn){
  if(!callable(fn)){closeQuiet({iterator:self});throw new TypeErr('not a function')}
}
function fail(self,error){closeQuiet({iterator:self});throw error}
function count(self,value){
  let n;
  try{n=+value}catch(e){fail(self,e)}
  if(n!==n||(n!==Infinity&&n>MAX))fail(self,new RangeErr('must be positive'));
  n=n<0?-floor(-n):floor(n);
  if(n<0)fail(self,new RangeErr('must be positive'));
  return n
}
function size(self,value,what){
  if(typeof value!=='number'||value!==value||floor(value)!==value||value===Infinity||value===-Infinity)
    fail(self,new TypeErr(what+' is not an integral number'));
  if(value<1||value>4294967295)fail(self,new RangeErr(what+' out of range'));
  return value
}

const methods={
  map(mapper){
    const self=receiver(this);callback(self,mapper);
    const r=direct(self);let index=0;
    return helper(()=>{
      const value=step(r);
      if(value===DONE)return DONE;
      try{return apply(mapper,undefined,[value,index++])}catch(e){closeQuiet(r);throw e}
    },()=>close(r))
  },
  filter(predicate){
    const self=receiver(this);callback(self,predicate);
    const r=direct(self);let index=0;
    return helper(()=>{
      for(;;){
        const value=step(r);
        if(value===DONE)return DONE;
        let keep;
        try{keep=apply(predicate,undefined,[value,index++])}catch(e){closeQuiet(r);throw e}
        if(keep)return value
      }
    },()=>close(r))
  },
  take(limit){
    const self=receiver(this);let remaining=count(self,limit);
    const r=direct(self);
    return helper(()=>{
      if(remaining===0){close(r);return DONE}
      if(remaining!==Infinity)remaining--;
      return step(r)
    },()=>close(r))
  },
  drop(limit){
    const self=receiver(this);let remaining=count(self,limit);
    const r=direct(self);
    return helper(()=>{
      while(remaining>0){
        if(remaining!==Infinity)remaining--;
        if(step(r)===DONE)return DONE
      }
      return step(r)
    },()=>close(r))
  },
  flatMap(mapper){
    const self=receiver(this);callback(self,mapper);
    const r=direct(self);let index=0,inner=null;
    return helper(()=>{
      for(;;){
        if(inner!==null){
          let value;
          try{value=step(inner)}catch(e){inner=null;closeQuiet(r);throw e}
          if(value!==DONE)return value;
          inner=null
        }
        const value=step(r);
        if(value===DONE)return DONE;
        try{inner=flattenable(apply(mapper,undefined,[value,index++]),false)}catch(e){closeQuiet(r);throw e}
      }
    },()=>{
      if(inner!==null){
        const current=inner;inner=null;
        try{close(current)}catch(e){closeQuiet(r);throw e}
      }
      close(r)
    },()=>close(r))
  },
  chunks(chunkSize){
    const self=receiver(this),limit=size(self,chunkSize,'chunkSize');
    const r=direct(self);
    return helper(()=>{
      const buffer=[];
      for(;;){
        const value=step(r);
        if(value===DONE)return buffer.length===0?DONE:buffer;
        define(buffer,buffer.length,{value,writable:true,enumerable:true,configurable:true});
        if(buffer.length===limit)return buffer
      }
    },()=>{if(!r.done)close(r)})
  },
  windows(windowSize,undersized=undefined){
    const self=receiver(this),limit=size(self,windowSize,'windowSize');
    if(undersized===undefined)undersized='only-full';
    else if(undersized!=='only-full'&&undersized!=='allow-partial')fail(self,new TypeErr('bad undersized option'));
    const r=direct(self);let buffer=[],emitted=false;
    return helper(()=>{
      for(;;){
        const value=step(r);
        if(value===DONE){
          if(undersized==='allow-partial'&&!emitted&&buffer.length>0&&buffer.length<limit){emitted=true;return buffer}
          return DONE
        }
        const next=[];let from=buffer.length===limit?1:0;
        for(let i=from;i<buffer.length;i++)define(next,next.length,{value:buffer[i],writable:true,enumerable:true,configurable:true});
        define(next,next.length,{value,writable:true,enumerable:true,configurable:true});
        buffer=next;
        if(buffer.length===limit){emitted=true;return buffer}
      }
    },()=>{if(!r.done)close(r)})
  },
  reduce(reducer){
    const self=receiver(this);callback(self,reducer);
    let r;
    try{r=direct(self)}catch(e){closeQuiet({iterator:self});throw e}
    let total,index=0;
    if(arguments.length>1)total=arguments[1];
    else {
      total=step(r);
      if(total===DONE)throw new TypeErr('empty iterator');
      index=1
    }
    for(;;){
      const value=step(r);
      if(value===DONE)return total;
      try{total=apply(reducer,undefined,[total,value,index++])}catch(e){closeQuiet(r);throw e}
    }
  },
  toArray(){
    const r=direct(receiver(this)),out=[];
    for(;;){
      const value=step(r);
      if(value===DONE)return out;
      define(out,out.length,{value,writable:true,enumerable:true,configurable:true})
    }
  },
  forEach(fn){
    const self=receiver(this);callback(self,fn);
    const r=direct(self);let index=0;
    for(;;){
      const value=step(r);
      if(value===DONE)return;
      try{apply(fn,undefined,[value,index++])}catch(e){closeQuiet(r);throw e}
    }
  },
  some(predicate){
    const self=receiver(this);callback(self,predicate);
    const r=direct(self);let index=0;
    for(;;){
      const value=step(r);
      if(value===DONE)return false;
      let found;
      try{found=apply(predicate,undefined,[value,index++])}catch(e){closeQuiet(r);throw e}
      if(found){close(r);return true}
    }
  },
  every(predicate){
    const self=receiver(this);callback(self,predicate);
    const r=direct(self);let index=0;
    for(;;){
      const value=step(r);
      if(value===DONE)return true;
      let kept;
      try{kept=apply(predicate,undefined,[value,index++])}catch(e){closeQuiet(r);throw e}
      if(!kept){close(r);return false}
    }
  },
  find(predicate){
    const self=receiver(this);callback(self,predicate);
    const r=direct(self);let index=0;
    for(;;){
      const value=step(r);
      if(value===DONE)return undefined;
      let found;
      try{found=apply(predicate,undefined,[value,index++])}catch(e){closeQuiet(r);throw e}
      if(found){close(r);return value}
    }
  },
  includes(searchElement,skippedElements=undefined){
    const self=receiver(this);let skip=0;
    if(skippedElements!==undefined){
      if(typeof skippedElements!=='number')fail(self,new TypeErr('not a number'));
      if(skippedElements!==skippedElements||(skippedElements!==Infinity&&skippedElements!==-Infinity&&floor(skippedElements)!==skippedElements))
        fail(self,new TypeErr('not an integral number'));
      if(skippedElements<0||(skippedElements!==Infinity&&skippedElements>MAX))fail(self,new RangeErr('must be positive'));
      skip=skippedElements===Infinity?MAX:skippedElements
    }
    const r=direct(self);let index=0;
    for(;;){
      const value=step(r);
      if(value===DONE)return false;
      if(index<skip){index++;continue}
      if(value===searchElement||(value!==value&&searchElement!==searchElement)){close(r);return true}
    }
  },
  join(separator){
    const self=receiver(this);let sep=',';
    if(separator!==undefined)try{sep=Str(separator)}catch(e){fail(self,e)}
    const r=direct(self);let out='',first=true;
    for(;;){
      const value=step(r);
      if(value===DONE)return out;
      if(!first)out+=sep;
      first=false;
      if(value!==undefined&&value!==null)try{out+=Str(value)}catch(e){closeQuiet(r);throw e}
    }
  },
  [Symbol.dispose](){
    const f=method(this,'return');
    if(f!==undefined)apply(f,this,[])
  },
};
for(const key of ownKeys(methods))hide(proto,key,methods[key]);
named(proto[Symbol.dispose],'[Symbol.dispose]');

// Web compatibility: both accessors refuse to shadow %Iterator.prototype%.
function setter(key){
  return function(value){
    if(!isObject(this))throw new TypeErr('not an object');
    if(this===proto)throw new TypeErr('cannot assign to the Iterator prototype');
    if(getOwn(this,key)===undefined)define(this,key,{value,writable:true,enumerable:true,configurable:true});
    else this[key]=value
  }
}
function accessor(key,label,value){
  const pair={get x(){return value},set x(v){apply(set,this,[v])}};
  const set=setter(key),d=getOwn(pair,'x');
  define(proto,key,{get:named(d.get,'get '+label),set:named(d.set,'set '+label),enumerable:false,configurable:true})
}
accessor(Symbol.toStringTag,'[Symbol.toStringTag]','Iterator');
accessor('constructor','constructor',Iterator);

function mode(options){
  if(options===undefined)options=create(null);
  else if(!isObject(options))throw new TypeErr('options is not an object');
  let value=options.mode;
  if(value===undefined)value='shortest';
  else if(value!=='shortest'&&value!=='longest'&&value!=='strict')throw new TypeErr('bad mode');
  let padding;
  if(value==='longest'){
    padding=options.padding;
    if(padding!==undefined&&!isObject(padding))throw new TypeErr('padding is not an object')
  }
  return {mode:value,padding}
}
function zipper(iters,kind,padding,finish){
  const total=iters.length,open=[];
  for(let i=0;i<total;i++)open[i]=iters[i];
  let live=total;
  const closeOpen=()=>closeAll(open,false,undefined);
  return helper(()=>{
    if(total===0)return DONE;
    const results=[];
    for(let i=0;i<total;i++){
      const r=open[i];let value;
      if(r===null)value=padding[i];
      else {
        try{value=step(r)}catch(e){open[i]=null;closeAll(open,true,e)}
        if(value===DONE){
          open[i]=null;live--;
          if(kind==='shortest'){closeOpen();return DONE}
          if(kind==='strict'){
            if(i!==0)closeAll(open,true,new TypeErr('iterators have different lengths'));
            for(let k=1;k<total;k++){
              const other=open[k];let item;
              try{item=step(other)}catch(e){open[k]=null;closeAll(open,true,e)}
              if(item===DONE)open[k]=null;
              else closeAll(open,true,new TypeErr('iterators have different lengths'))
            }
            return DONE
          }
          if(live===0)return DONE;
          value=padding[i]
        }
      }
      results[i]=value
    }
    return finish(results)
  },closeOpen)
}
const statics={
  from(O){
    const record=flattenable(O,true);
    if(apply(isPrototypeOf,proto,[record.iterator]))return record.iterator;
    return new Wrap(record)
  },
  concat(...items){
    const sources=[];
    for(let i=0;i<items.length;i++){
      const item=items[i];
      if(!isObject(item))throw new TypeErr('not an object');
      const open=method(item,iteratorSymbol);
      if(open===undefined)throw new TypeErr('not iterable');
      sources[i]={open,item}
    }
    let index=0,inner=null;
    return helper(()=>{
      for(;;){
        if(inner!==null){
          let value;
          try{value=step(inner)}catch(e){inner=null;throw e}
          if(value!==DONE)return value;
          inner=null
        }
        if(index===sources.length)return DONE;
        const source=sources[index++],iterator=apply(source.open,source.item,[]);
        if(!isObject(iterator))throw new TypeErr('not an object');
        inner=direct(iterator)
      }
    },()=>{if(inner!==null){const current=inner;inner=null;close(current)}},()=>{})
  },
  zip(iterables,options=undefined){
    if(!isObject(iterables))throw new TypeErr('not an object');
    const settings=mode(options),iters=[],padding=[];
    const open=method(iterables,iteratorSymbol);
    if(open===undefined)throw new TypeErr('not iterable');
    const opened=apply(open,iterables,[]);
    if(!isObject(opened))throw new TypeErr('not an object');
    const input=direct(opened);
    for(;;){
      let value;
      try{value=step(input)}catch(e){closeAll(iters,true,e)}
      if(value===DONE)break;
      let r;
      try{r=flattenable(value,false)}catch(e){
        const all=[input];
        for(let i=0;i<iters.length;i++)all[i+1]=iters[i];
        closeAll(all,true,e)
      }
      iters[iters.length]=r
    }
    const total=iters.length;
    if(settings.mode==='longest'){
      if(settings.padding===undefined)for(let i=0;i<total;i++)padding[i]=undefined;
      else {
        let source;
        try{
          const f=method(settings.padding,iteratorSymbol);
          if(f===undefined)throw new TypeErr('not iterable');
          const it=apply(f,settings.padding,[]);
          if(!isObject(it))throw new TypeErr('not an object');
          source=direct(it)
        }catch(e){closeAll(iters,true,e)}
        let using=true;
        for(let i=0;i<total;i++){
          if(using){
            let value;
            try{value=step(source)}catch(e){closeAll(iters,true,e)}
            if(value===DONE)using=false;
            else padding[i]=value
          }
          if(!using)padding[i]=undefined
        }
        if(using)try{close(source)}catch(e){closeAll(iters,true,e)}
      }
    }
    return zipper(iters,settings.mode,padding,results=>results)
  },
  zipKeyed(iterables,options=undefined){
    if(!isObject(iterables))throw new TypeErr('not an object');
    const settings=mode(options),iters=[],keys=[],padding=[];
    const all=ownKeys(iterables);
    for(let i=0;i<all.length;i++){
      const key=all[i];
      try{
        const d=getOwn(iterables,key);
        if(d===undefined||!d.enumerable)continue;
        const value=iterables[key];
        if(value===undefined)continue;
        const r=flattenable(value,false);
        keys[keys.length]=key;iters[iters.length]=r
      }catch(e){closeAll(iters,true,e)}
    }
    const total=iters.length;
    if(settings.mode==='longest'){
      if(settings.padding===undefined)for(let i=0;i<total;i++)padding[i]=undefined;
      else for(let i=0;i<total;i++){
        try{padding[i]=settings.padding[keys[i]]}catch(e){closeAll(iters,true,e)}
      }
    }
    return zipper(iters,settings.mode,padding,results=>{
      const out=create(null);
      for(let i=0;i<total;i++)define(out,keys[i],{value:results[i],writable:true,enumerable:true,configurable:true});
      return out
    })
  },
};
for(const key of ownKeys(statics))hide(Iterator,key,statics[key]);
hide(globalThis,'Iterator',Iterator);
})();
