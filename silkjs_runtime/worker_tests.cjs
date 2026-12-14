'use strict';
const assert = require('node:assert/strict');
const { Worker } = require('node:worker_threads');

function done(worker) {
  return new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('exit', resolve);
  });
}
async function main() {
  globalThis.outside = 'host';
  const relay = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    const state = typeof globalThis.outside;
    globalThis.outside = 'worker';
    parentPort.once('message', msg => {
      parentPort.postMessage({
        state, same: msg.self === msg, data: workerData,
        shared: msg.list[0] === msg.list[1],
        bytes: Array.from(msg.view), offset: msg.view.byteOffset,
        alias: msg.view.buffer === msg.bytes, big: msg.big,
        negative: Object.is(msg.zero, -0)
      });
    });
  `, { eval: true, workerData: { n: 43 } });
  const completion = done(relay);
  const part = {};
  const bytes = Uint8Array.from([10, 20, 30]).buffer;
  const msg = { list: [part, part], big: 12345678901234567890n,
    bytes, view: new Uint8Array(bytes, 1), zero: -0 };
  msg.self = msg;
  let result;
  relay.on('message', value => { result = value; });
  relay.postMessage(msg, [bytes]);
  assert.equal(bytes.byteLength, 0);
  assert.equal(await completion, 0);
  assert.equal(result.state, 'undefined');
  assert.equal(globalThis.outside, 'host');
  assert.equal(result.data.n, 43);
  assert.equal(result.same && result.shared && result.alias && result.negative, true);
  assert.equal(result.big, msg.big);
  assert.deepEqual(result.bytes, [20, 30]);
  assert.equal(result.offset, 1);
  for (const work of [
    'while(true){}',
    'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);'
  ]) {
    const busy = new Worker("require('worker_threads').parentPort.postMessage(1);" + work, { eval: true });
    await new Promise((resolve,reject) => {
      busy.on('message', resolve);
      busy.on('error', reject);
    });
    assert.equal(await busy.terminate(), 1);
  }
  console.log('Worker isolation, transfer, graph and interruption checks passed');
}
main().catch(error => {console.error(error.message,error.stack);process.exitCode=1;});
