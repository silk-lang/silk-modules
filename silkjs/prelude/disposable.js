// DisposableStack and AsyncDisposableStack (ECMA-262 explicit resource
// management). The pinned SilkJS engine implements them natively in
// js_disposable_stack*.silk; this script follows the same spec steps. It
// keeps its own references to the intrinsics it uses, so later changes to
// globals do not affect it. Install after the promise and iterator preludes.
(function(){
const apply=Reflect.apply,define=Object.defineProperty,setProto=Object.setPrototypeOf;
const TypeErr=TypeError,RefErr=ReferenceError,Suppressed=SuppressedError;
const disposeSymbol=Symbol.dispose,asyncDisposeSymbol=Symbol.asyncDispose,tag=Symbol.toStringTag;
const Prom=Promise,resolve=Promise.resolve.bind(Promise),then=Promise.prototype.then;
function isObject(v){return (typeof v==='object'&&v!==null)||typeof v==='function'}
function callable(v){return typeof v==='function'}
function hide(target,key,value){define(target,key,{value,writable:true,enumerable:false,configurable:true})}
// A thrown value joins earlier ones as SuppressedError(error, suppressed).
function suppress(state,error){
  if(!state.failed){state.failed=true;state.error=error;return}
  const wrapped=new Suppressed(error,state.error);
  state.error=wrapped
}
function getDispose(value){
  const f=value[disposeSymbol];
  if(f===undefined||f===null)throw new TypeErr('value is not disposable');
  if(!callable(f))throw new TypeErr('Symbol.dispose is not a function');
  return f
}
function getAsyncDispose(value){
  let f=value[asyncDisposeSymbol];
  if(f===undefined||f===null){
    const sync=value[disposeSymbol];
    if(sync===undefined||sync===null)throw new TypeErr('value is not async disposable');
    if(!callable(sync))throw new TypeErr('Symbol.dispose is not a function');
    // The result of a synchronous disposer is never awaited.
    return function(){
      try{apply(sync,this,[])}catch(e){return Prom.reject(e)}
      return resolve(undefined)
    }
  }
  if(!callable(f))throw new TypeErr('Symbol.asyncDispose is not a function');
  return f
}

class DisposableStack{
  #disposed=false;
  #stack=[];
  // A non-object newTarget.prototype falls back to this intrinsic, not
  // to Object.prototype as for an ordinary class.
  constructor(){if(!isObject(new.target.prototype))setProto(this,DisposableStack.prototype)}
  static #adopt(target,stack){target.#stack=stack}
  get disposed(){return this.#disposed}
  dispose(){
    if(this.#disposed)return undefined;
    this.#disposed=true;
    const stack=this.#stack;this.#stack=[];
    const state={failed:false,error:undefined};
    for(let i=stack.length-1;i>=0;i--){
      const r=stack[i];
      try{apply(r.method,r.value,r.args)}catch(e){suppress(state,e)}
    }
    if(state.failed)throw state.error;
    return undefined
  }
  use(value){
    if(this.#disposed)throw new RefErr('DisposableStack is disposed');
    if(value===null||value===undefined)return value;
    if(!isObject(value))throw new TypeErr('value is not an object');
    const method=getDispose(value);
    const stack=this.#stack;
    stack[stack.length]={value,method,args:[]};
    return value
  }
  adopt(value,onDispose){
    if(this.#disposed)throw new RefErr('DisposableStack is disposed');
    if(!callable(onDispose))throw new TypeErr('onDispose is not a function');
    const stack=this.#stack;
    stack[stack.length]={value:undefined,method:onDispose,args:[value]};
    return value
  }
  defer(onDispose){
    if(this.#disposed)throw new RefErr('DisposableStack is disposed');
    if(!callable(onDispose))throw new TypeErr('onDispose is not a function');
    const stack=this.#stack;
    stack[stack.length]={value:undefined,method:onDispose,args:[]};
    return undefined
  }
  move(){
    if(this.#disposed)throw new RefErr('DisposableStack is disposed');
    const next=new DisposableStack();
    DisposableStack.#adopt(next,this.#stack);
    this.#stack=[];
    this.#disposed=true;
    return next
  }
}

class AsyncDisposableStack{
  #disposed=false;
  #stack=[];
  // A non-object newTarget.prototype falls back to this intrinsic, not
  // to Object.prototype as for an ordinary class.
  constructor(){if(!isObject(new.target.prototype))setProto(this,AsyncDisposableStack.prototype)}
  static #adopt(target,stack){target.#stack=stack}
  static #check(target){return #stack in target}
  get disposed(){return this.#disposed}
  disposeAsync(){
    if(!isObject(this)||!AsyncDisposableStack.#check(this))
      return Prom.reject(new TypeErr('not an AsyncDisposableStack'));
    if(this.#disposed)return resolve(undefined);
    this.#disposed=true;
    const stack=this.#stack;this.#stack=[];
    return run(stack)
  }
  use(value){
    if(this.#disposed)throw new RefErr('AsyncDisposableStack is disposed');
    const stack=this.#stack;
    if(value===null||value===undefined){
      stack[stack.length]={value:undefined,method:undefined,args:[]};
      return value
    }
    if(!isObject(value))throw new TypeErr('value is not an object');
    const method=getAsyncDispose(value);
    stack[stack.length]={value,method,args:[]};
    return value
  }
  adopt(value,onDisposeAsync){
    if(this.#disposed)throw new RefErr('AsyncDisposableStack is disposed');
    if(!callable(onDisposeAsync))throw new TypeErr('onDisposeAsync is not a function');
    const stack=this.#stack;
    stack[stack.length]={value:undefined,method:onDisposeAsync,args:[value]};
    return value
  }
  defer(onDisposeAsync){
    if(this.#disposed)throw new RefErr('AsyncDisposableStack is disposed');
    if(!callable(onDisposeAsync))throw new TypeErr('onDisposeAsync is not a function');
    const stack=this.#stack;
    stack[stack.length]={value:undefined,method:onDisposeAsync,args:[]};
    return undefined
  }
  move(){
    if(this.#disposed)throw new RefErr('AsyncDisposableStack is disposed');
    const next=new AsyncDisposableStack();
    AsyncDisposableStack.#adopt(next,this.#stack);
    this.#stack=[];
    this.#disposed=true;
    return next
  }
}

// DisposeResources for async-dispose resources: each result is awaited, and
// a null or undefined resource still costs one await.
async function run(stack){
  const state={failed:false,error:undefined};
  let needsAwait=false,hasAwaited=false;
  for(let i=stack.length-1;i>=0;i--){
    const r=stack[i];
    if(r.method===undefined){needsAwait=true;continue}
    try{
      const result=apply(r.method,r.value,r.args);
      hasAwaited=true;
      await result
    }catch(e){suppress(state,e)}
  }
  if(needsAwait&&!hasAwaited)await undefined;
  if(state.failed)throw state.error;
  return undefined
}

const syncProto=DisposableStack.prototype,asyncProto=AsyncDisposableStack.prototype;
hide(syncProto,disposeSymbol,syncProto.dispose);
define(syncProto,tag,{value:'DisposableStack',writable:false,enumerable:false,configurable:true});
hide(asyncProto,asyncDisposeSymbol,asyncProto.disposeAsync);
define(asyncProto,tag,{value:'AsyncDisposableStack',writable:false,enumerable:false,configurable:true});
// %AsyncIteratorPrototype%[Symbol.asyncDispose] calls return() and
// resolves to undefined once its result settles.
const asyncIteratorProto=Object.getPrototypeOf(Object.getPrototypeOf((async function*(){}).prototype));
const asyncDisposer={[asyncDisposeSymbol](){
  const iterator=this;
  return new Prom((settle,reject)=>{
    let finish;
    try{
      finish=iterator.return;
      if(finish===null)finish=undefined;
      if(finish!==undefined&&!callable(finish))throw new TypeErr('return is not a function')
    }catch(e){reject(e);return}
    if(finish===undefined){settle(undefined);return}
    let wrapper;
    try{wrapper=resolve(apply(finish,iterator,[undefined]))}catch(e){reject(e);return}
    apply(then,wrapper,[()=>settle(undefined),reject])
  })
}};
hide(asyncIteratorProto,asyncDisposeSymbol,asyncDisposer[asyncDisposeSymbol]);
hide(globalThis,'DisposableStack',DisposableStack);
hide(globalThis,'AsyncDisposableStack',AsyncDisposableStack);
})();
