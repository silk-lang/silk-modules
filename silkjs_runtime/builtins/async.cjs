'use strict';
const assert=require('node:assert/strict');
const h=require('node:async_hooks');
const local=new h.AsyncLocalStorage({name:'context',defaultValue:'default'});
const live=new Map(),history=[];
const hooks=h.createHook({
  init(id,type,trigger){live.set(id,type);history.push(type);assert.ok(trigger>=0);},
  before(id){assert.equal(h.executionAsyncId(),id);},
  after(id){assert.equal(h.executionAsyncId(),id);},
  destroy(id){live.delete(id);},
  promiseResolve(id){assert.ok(id>1);history.push('resolved');}
});
async function main(){
  assert.equal(local.name,'context');
  assert.equal(h.asyncWrapProviders.PROMISE,27);
  assert.throws(()=>h.createHook({init:1}),{code:'ERR_ASYNC_CALLBACK'});
  hooks.enable();
  assert.equal(local.getStore(),'default');
  const bound=local.run('bound',()=>h.AsyncLocalStorage.bind(()=>local.getStore()));
  assert.equal(bound(),'bound');
  const resource=new h.AsyncResource('probe');
  resource.runInAsyncScope(()=>{
    assert.equal(h.executionAsyncResource(),resource);
    assert.equal(h.executionAsyncId(),resource.asyncId());
  });
  resource.emitDestroy();
  assert.equal(live.has(resource.asyncId()),false);
  let callbacks=0;
  await Promise.all(['one','two'].map(value=>local.run(value,async()=>{
    assert.equal(local.exit(()=>local.getStore()),'default');
    await new Promise(resolve=>setTimeout(()=>{
      assert.equal(local.getStore(),value);
      callbacks++;
      resolve();
    },1));
    assert.equal(local.getStore(),value);
    await Promise.resolve().then(()=>assert.equal(local.getStore(),value));
    assert.equal(local.getStore(),value);
  })));
  assert.equal(callbacks,2);
  assert.equal(local.getStore(),'default');
  for(const kind of ['probe','Timeout','PROMISE','resolved'])assert.ok(history.includes(kind),kind);
  hooks.disable();
  local.disable();
  await Promise.resolve();
  console.log('Async context and resource lifecycle passed');
}
main().catch(e=>{console.error(e.message,e.stack);process.exitCode=1;});
