'use strict';
const assert = require('node:assert/strict');
const os = require('node:os');
assert.equal(Object.prototype.toString.call(navigator), '[object Navigator]');
assert.equal(navigator instanceof Navigator, true);
assert.throws(() => new Navigator(), {code:'ERR_ILLEGAL_CONSTRUCTOR'});
assert.throws(() => Navigator.prototype.language, {code:'ERR_INVALID_THIS'});
assert.equal(navigator.userAgent, 'Node.js/' + process.versions.node.split('.')[0]);
assert.ok(navigator.language.length > 1);
assert.deepEqual(navigator.languages, [navigator.language]);
assert.equal(Object.isFrozen(navigator.languages), true);
assert.equal(navigator.languages, navigator.languages);
assert.equal(navigator.hardwareConcurrency, os.availableParallelism());
assert.ok(navigator.hardwareConcurrency >= 1);
if (process.platform === 'linux') assert.equal(navigator.platform, 'Linux ' + (process.arch === 'x64' ? 'x86_64' : process.arch));
if (process.platform === 'darwin') assert.equal(navigator.platform, 'MacIntel');
assert.equal(navigator.locks, require('node:worker_threads').locks);

const { locks } = require('node:worker_threads');
(async function() {
  assert.equal(Object.prototype.toString.call(locks), '[object LockManager]');
  assert.throws(() => new locks.constructor(), TypeError);
  await assert.rejects(locks.query.call({}), { code: 'ERR_INVALID_THIS' });
  await assert.rejects(locks.request('t', {mode:'abc'}, () => {}), { code: 'ERR_INVALID_ARG_VALUE' });
  await assert.rejects(locks.request('t', {signal:null}, () => {}), { code: 'ERR_INVALID_ARG_TYPE' });
  await assert.rejects(locks.request('t', {signal: new AbortController().signal, ifAvailable:true}, () => {}), { name: 'NotSupportedError' });
  await assert.rejects(locks.request('t', {signal:AbortSignal.abort('stop')}, () => {}), x=>x==='stop');
  await assert.rejects(locks.request(Symbol('x'), () => {}), TypeError);
  await assert.rejects(locks.request('x', () => { throw new RangeError(); }), RangeError);
  let readerDone;
  const order = [];
  const first = locks.request('🧵', {mode:'shared'}, ()=>new Promise(resolve => {readerDone = resolve}));
  const controller = new AbortController();
  const writer = locks.request('🧵', {signal:controller.signal}, ()=>order.push('writer'));
  const check = assert.rejects(writer, x=>x===false);
  const reader = locks.request('🧵', {mode:'shared'}, ()=>order.push('reader'));
  assert.equal((await locks.query()).pending.length, 2);
  assert.equal(await locks.request('🧵', {mode:'shared',ifAvailable:true}, lock=>lock),null);
  controller.abort(false);
  await check;
  await reader;
  assert.deepEqual(order,['reader']);
  readerDone();
  await first;
  let release;
  const victim = locks.request('k', ()=>new Promise(r => { release=r; }));
  const rejected = assert.rejects(victim, {name:'AbortError'});
  const replacement = locks.request('k',{steal:true}, ()=>42);
  release();
  await rejected;
  assert.equal(await replacement,42);
  assert.deepEqual(await locks.query(),{held:[],pending:[]});
  let active = false;
  let next = 0;
  const queue = [];
  for (let i=0; i<32; i++) {
    queue.push(locks.request('serial', async lock => {
      assert.equal(lock.mode, 'exclusive');
      assert.equal(next++, i);
      assert.equal(active, false);
      active = true;
      await Promise.resolve();
      active = false;
    }));
  }
  await Promise.all(queue);
  assert.equal(next, 32);
  assert.deepEqual(await locks.query(), {held:[],pending:[]});
  const dc = require('node:diagnostics_channel');
  const events=[];
  for(const name of ['start','grant','end','miss'])
    dc.subscribe('locks.request.'+name, (data,key)=>events.push([key,data.name,data.mode]));
  await locks.request('task',async()=>await locks.request('task',{ifAvailable:true},lock=>assert.equal(lock,null)));
  assert.deepEqual(events.map(x=>x[0]), [
    'locks.request.start','locks.request.grant','locks.request.start',
    'locks.request.miss','locks.request.end','locks.request.end'
  ]);
  assert.deepEqual(events[0],['locks.request.start','task','exclusive']);
  console.log('Navigator identity, lock cancellation, revocation and queueing passed');
})().catch(err=>{console.error(err); process.exitCode = 1});
