// Exercise cancellation and adapter errors with the actual Silk callbacks,
// including a late promise arriving after the same slot has been reused.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { WebGPUHost } from './host.mjs';
import { schema } from './generated_schema.mjs';

for (const path of process.argv.slice(2)) {
  const requests = [];
  const host = new WebGPUHost({gpu:{
    requestAdapter() {
      const result = Promise.withResolvers();
      requests.push(result);
      return result.promise;
    },
  }});
  const messages = [];
  const guest = await WebAssembly.instantiate(await readFile(path),{
    env:{ ...host.imports, sample_output(kind,ptr,n) {
      assert.equal(kind,3);
      messages.push(host.string(ptr,n));
    }},
  });
  host.attach(guest.instance);
  for (const [,name] of schema.callbackExports) assert.equal(typeof host.exports[name],'function');
  assert.equal(Object.keys(host.imports).length,schema.functions.length+3);
  assert.equal(host.call('sample_start',6),0);
  const old = host.call('sample_start',1);
  assert(old);
  assert.equal(host.call('sample_start',2),0);
  assert.equal(host.call('sample_drop',old),0);
  host.assertClean();
  const active = host.call('sample_start',2);
  assert(active && active !== old);
  assert.equal(host.call('sample_poll',old),-1);
  assert.equal(host.call('sample_drop',old),-1);
  requests[0].resolve({});
  await Promise.resolve();
  assert.equal(host.call('sample_poll',active),0);
  requests[1].resolve(null);
  await Promise.resolve();
  assert.equal(host.call('sample_poll',active),-1);
  assert.deepEqual(messages,['No matching browser adapter']);
  assert.equal(host.call('sample_drop',active),0);
  host.assertClean();
  console.log(path,'cancelled adapter, slot reuse, stale-token rejection and failure cleanup');
}
