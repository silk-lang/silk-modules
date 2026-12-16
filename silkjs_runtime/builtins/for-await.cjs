'use strict';
const assert=require('node:assert/strict');
const { PassThrough }=require('node:stream');
const delay=value=>new Promise(resolve=>setTimeout(resolve,2,value));
(async()=>{
  const stream=new PassThrough();
  const order=[];
  const reading=(async()=>{
    for await(const part of stream)order.push(part.toString());
    order.push('end')
  })();
  order.push('write');stream.end('value');
  await reading;
  assert.deepStrictEqual(order,['write','value','end']);
  const close=[];
  const src={
    [Symbol.asyncIterator](){return this},
    next(){return delay({done:false,value:Promise.resolve(2)})},
    async return(){await delay(0);close.push('return');return {done:true}}
  };
  for await(const item of src){
    assert.ok(item instanceof Promise);
    assert.equal(await item,2);
    close.push('body');
    break
  }
  close.push('after');
  assert.deepStrictEqual(close,['body','return','after']);
  const failure=new Error('rejected next');
  src.next=()=>Promise.reject(failure);
  try{for await(const item of src)assert.fail('unreachable')}catch(e){assert.equal(e,failure)}
  assert.equal(close.length,3);
  const items=[];
  const syncValues=(async()=>{for await(const item of [1,delay(3)])items.push(item)})();
  items.push(0);await syncValues;
  assert.deepStrictEqual(items,[0,1,3]);
  const sync={[Symbol.iterator](){return this},next(){return {done:false,value:Promise.reject(failure)}},return(){items.push(4);return {done:true}}};
  try{for await(const item of sync)assert.fail('unreachable')}catch(e){assert.equal(e,failure)}
  assert.equal(items[3],4);
  console.log('pending async iterator reads passed')
})().catch(err=>{process.stderr.write(String(err.stack||err)+'\n');process.exitCode=1});
