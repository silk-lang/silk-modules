'use strict';
const assert=require('node:assert/strict');
const EventEmitter=require('node:events');
const e=new EventEmitter();
let calls=0;
function listener(){calls++}
e.on('x',listener).once('x',listener);
assert.equal(e.listenerCount('x',listener),2);
assert.equal(e.listeners('x')[1],listener);
assert.equal(e.rawListeners('x')[1].listener,listener);
e.removeListener('x',listener);
e.emit('x');e.emit('x');
assert.equal(calls,2);
e.once('__proto__',listener);
e.emit('__proto__');e.emit('__proto__');
assert.equal(calls,3);
e.once('close',listener).off('close',listener);
assert.equal(e.emit('close'),false);
console.log('Emitter identity and one-shot removal passed');
