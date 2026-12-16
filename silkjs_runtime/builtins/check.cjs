'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const util = require('node:util');
const original = util.parseEnv;
assert.equal(original, require('util').parseEnv);
assert.equal(original, process.getBuiltinModule('node:util').parseEnv);
assert.equal(original('A=foo').A, 'foo');
assert.equal(new util.MIMEType('Text/Plain').essence, 'text/plain');
assert.deepEqual(util.diff('ax', 'bx'), [[1, 'a'], [-1, 'b'], [0, 'x']]);
assert.equal(util.getSystemErrorName(-require('node:os').constants.errno.ENOENT), 'ENOENT');
const controller = new AbortController();
const signal = AbortSignal.any([controller.signal]);
let count = 0;
signal.addEventListener('abort', () => count++);
controller.abort('reason');
controller.abort('ignored');
assert.equal(count, 1);
assert.equal(signal.reason, 'reason');
const fd = fs.openSync('/dev/null', 'r');
try { assert.ok(fs.fstatSync(fd).isCharacterDevice()); }
finally { fs.closeSync(fd); }
assert.throws(() => fs.fstatSync(fd), { code: 'EBADF' });
console.log('runtime builtins ok');
