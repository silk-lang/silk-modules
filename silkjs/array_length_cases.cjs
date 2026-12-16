'use strict';

// Compare both the immediate result and the state after a failed operation.
// For example, shrinking across a permanent index can remove higher indices.
function attempt(operation) {
  try { return String(operation()); }
  catch (error) { return error.name; }
}
function output(...values) {
  console.log(values.join(' | '));
}
function state(array) {
  const d = Object.getOwnPropertyDescriptor(array, 'length');
  return [array.length, d.value, d.writable, d.enumerable, d.configurable,
          Object.keys(array).join(), Object.isFrozen(array), Object.isSealed(array)].join('/');
}

const values = [0, 1, 2, 3, 4, 7, 1.5, NaN, -1, -0, 4294967296, '2', null, true, 1n, Symbol()];
for (const kind of ['ordinary', 'fixed', 'permanent', 'sealed', 'frozen', 'nonextensible']) {
  for (const value of values) {
    const array = [1, , 3];
    if (kind === 'fixed') Object.defineProperty(array, 'length', {writable: false});
    if (kind === 'permanent') Object.defineProperty(array, 1, {value: 5, configurable: false});
    if (kind === 'sealed') Object.seal(array);
    if (kind === 'frozen') Object.freeze(array);
    if (kind === 'nonextensible') Object.preventExtensions(array);
    output(kind, String(value),
           attempt(() => Reflect.defineProperty(array, 'length', {value, writable: false})),
           state(array), attempt(() => Reflect.set(array, 'length', 1)),
           attempt(() => Reflect.set(array, 6, 10)), state(array));
  }
}

const operations = {
  push: a => a.push(4),
  pop: a => a.pop(),
  shift: a => a.shift(),
  unshift: a => a.unshift(4),
  splice: a => a.splice(0, 1, 2),
  index: a => a[5] = 8,
  length: a => a.length = 1,
  define: a => Reflect.defineProperty(a, 7, {value: 1})
};
for (let flags = 0; flags < 8; flags++) {
  for (const name of Object.keys(operations)) {
    const array = [10, 20, 30];
    if (flags & 1) Object.defineProperty(array, 'length', {writable: false});
    if (flags & 2) Object.defineProperty(array, 1, {configurable: false});
    if (flags & 4) Object.preventExtensions(array);
    output(flags, name, attempt(() => operations[name](array)), state(array), array.join());
  }
}

const input = [1, 2];
input.length = {valueOf() { console.log('coerce'); return 3; }};
output(state(input),
       attempt(() => Reflect.defineProperty(input, 'length', {value: 2, get: undefined})),
       attempt(() => Reflect.defineProperty(input, 'length', {set: undefined})));
const large = [1, 2];
large[4294967294] = 9;
large.foo = 'hi';
output(state(large), large[4294967294], Object.getOwnPropertyNames(large).join(),
       large.pop(), large.length, Object.keys(large).join());
output(large.push(7), attempt(() => large.push(8)), state(large), large[4294967295]);

for (const key of [new Number(0), new String('0'), {toString() { return '0'; }}]) {
  input[key] = 5;
  output(input[key], input[0], delete input[key], Object.keys(input).join());
}

// The highest permanent index stops truncation, even in sparse storage.
const sparse = [];
for (const index of [1, 4294967293, 1024, 4294967294, 4294967292, 9000000, 130000000, 4200000]) {
  Object.defineProperty(sparse, index, {
    value: index, writable: true, configurable: index !== 9000000, enumerable: true
  });
}
output(sparse.length, Object.keys(sparse).join(), Reflect.ownKeys(sparse).join());
output(sparse[4294967293], sparse[4200000], Object.getOwnPropertyDescriptor(sparse, 9000000).configurable);
output(Reflect.defineProperty(sparse, 'length', {value: 2, writable: false}), state(sparse));
output(Reflect.defineProperty(sparse, 9000001, {value: 5}), Reflect.set(sparse, 9000001, 3), sparse.length);
output(Reflect.set(sparse, 9000000, 8), sparse[9000000], delete sparse[4200000], Object.keys(sparse).join());
output(Object.keys(Object.assign({}, sparse)).join(), Object.keys({...sparse}).join());
console.log('done');
