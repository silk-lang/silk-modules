'use strict';
const vm = require('node:vm');
const assert = require('node:assert/strict');

async function run() {
  const module = new vm.SourceTextModule(
    'export const {x: answer, y = 2} = {x: 40}; export let [v,w] = [4,9];'
  );
  await module.link(() => {});
  await module.evaluate();
  assert.equal(module.namespace.answer + module.namespace.y, 42);
  assert.equal(module.namespace.w, 9);

  const source = '(function() { return ++count; })';
  const first = new vm.Script(source);
  const second = new vm.Script(source, { cachedData: first.createCachedData() });
  assert.equal(second.cachedDataRejected, false);
  const a = vm.createContext({ count: 1 }), b = vm.createContext({ count: 100 });
  const nextA = first.runInContext(a), nextB = second.runInContext(b);
  assert.equal(nextA(), 2);
  assert.equal(nextB(), 101);
  assert.equal(nextA(), 3);
  assert.equal(a.count, 3);
  assert.equal(b.count, 101);

  const target = {};
  assert.throws(() => target.missing(), error => {
    assert.equal(error.message, 'target.missing is not a function');
    assert.deepEqual(Object.getOwnPropertySymbols(error), []);
    assert.equal(Reflect.ownKeys(error).includes('stack'), true);
    assert.match(error.stack, /vm\.cjs:/);
    return true;
  });
  console.log('VM bindings and diagnostics passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
