const { Blob, File } = require('buffer');
const { EOL } = require('os');
const pending = [];
let checks = 0;
let failed = 0;
function wrong(message) {
  failed++;
  console.log('failure', message);
  throw new Error(message);
}
const common = {
  mustCall(fn) {
    const ticket = { count: 0 };
    pending.push(ticket);
    return (...args) => { ticket.count++; if (fn) return fn(...args); };
  },
  mustNotCall() { return () => wrong('Unexpected callback'); }
};
function assert(test) { if (!test) wrong('Expected truthy result'); checks++; }
assert.ok = assert;
assert.strictEqual = (actual, expected) => {
  if (actual !== expected) wrong('Expected ' + String(expected) + ' got ' + String(actual));
  checks++;
};
assert.notStrictEqual = (actual, expected) => assert(actual !== expected);
assert.deepStrictEqual = (actual, expected) => {
  if (expected instanceof ArrayBuffer) {
    assert(actual instanceof ArrayBuffer);
    assert.strictEqual(Array.from(new Uint8Array(actual)).join(','), Array.from(new Uint8Array(expected)).join(','));
  } else {
    assert.strictEqual(Object.keys(actual).length, Object.keys(expected).length);
    for (const key of Object.keys(expected)) assert.strictEqual(actual[key], expected[key]);
  }
};
function matchError(error, expected) {
  for (const key of Object.keys(expected)) assert.strictEqual(error[key], expected[key]);
}
assert.throws = (fn, expected) => {
  try { fn(); } catch (error) { matchError(error, expected); return; }
  wrong('Expected exception');
};
assert.rejects = async (fn, expected) => {
  try { await (typeof fn === 'function' ? fn() : fn); } catch (error) { matchError(error, expected); return; }
  wrong('Expected rejection');
};
process.on('beforeExit', () => {
  for (const ticket of pending) assert.strictEqual(ticket.count, 1);
  console.log('verified', checks, pending.length, failed);
});
assert.equal = assert.strictEqual;
assert.deepEqual = assert.deepStrictEqual;
