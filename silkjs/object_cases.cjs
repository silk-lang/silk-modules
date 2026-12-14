'use strict';
function show(...args) {
  console.log(JSON.stringify(args));
}
function error(fn) {
  try {
    fn();
    return 'no error';
  } catch (e) {
    return e.name;
  }
}
show(Object.prototype.toString.call(Reflect), Object.isExtensible(Reflect));
for (const name of Object.getOwnPropertyNames(Reflect).sort()) {
  const desc = Object.getOwnPropertyDescriptor(Reflect, name);
  show(name, desc.value.name, desc.value.length, desc.writable, desc.enumerable, desc.configurable);
}
const sym = Symbol('field');
const target = Object.create({inherited: true}, {
  [sym]: {value: 1, writable: true},
  z: {value: 0, configurable: true},
  2: {value: -0},
  0: {value: NaN}
});
show(Object.keys(target), Object.getOwnPropertyNames(target), Reflect.ownKeys(target).map(String));
show(Reflect.has(target, 'inherited'), Object.hasOwn(target, 'inherited'), Object.hasOwn(target, sym));
show(Reflect.defineProperty(target, '0', {value: NaN}), Reflect.defineProperty(target, '2', {value: 0}));
show(Reflect.defineProperty(target, sym, {writable: false}), Reflect.set(target, sym, 5), target[sym]);
show(Reflect.deleteProperty(target, sym), error(() => { delete target[sym]; }));
show(Reflect.preventExtensions(target), Reflect.deleteProperty(target, 'z'), Reflect.set(target, 'z', 3));
show(Object.isFrozen(target), Object.isSealed(target), Object.isExtensible(target));
const sink = {};
const acc = {set x(v) { this.n = v; }, get x() { return this.n + 1; }};
Object.freeze(acc);
show(Reflect.set(acc, 'x', 8, sink), Reflect.get(acc, 'x', sink), sink);
show(Reflect.set({x: 1}, 'x', 6, acc), Reflect.set({x: 1}, 'x', 6, true));
const child = Object.preventExtensions(Object.create({set k(v) { sink.k = v; }}));
child.k = 3;
show(sink, Reflect.setPrototypeOf(child, null), Reflect.setPrototypeOf(child, Object.getPrototypeOf(child)));
show(error(() => { Object.setPrototypeOf(child, {}); }), Reflect.setPrototypeOf({}, null));
const proto = {};
show(Reflect.setPrototypeOf(proto, Object.create(proto)));
const entries = Object.fromEntries([['__proto__', true], [sym, 1], [42, 'a'], [sym, 'b']]);
show(Object.getPrototypeOf(entries) === Object.prototype, entries.__proto__, entries[sym], entries[42]);
const iterator = {
  [Symbol.iterator]() { return this; },
  next() { return {value: 42, done: false}; },
  return() { sink.closed = true; return {}; }
};
show(error(() => Object.fromEntries(iterator)), sink.closed);
const state = {};
const attrs = {
  get enumerable() { state.e = 1; return true; },
  get configurable() { state.c = 1; return false; },
  get value() { state.v = 1; return 3; },
  get writable() { state.w = 1; return true; }
};
const row = {};
show(Reflect.defineProperty(row, 'a', attrs), Object.keys(state), Object.getOwnPropertyDescriptors(row));
show(error(() => Object.defineProperties(row, {b: attrs, c: {get: 1}})), Object.hasOwn(row, 'b'));
const proxy = new Proxy(row, {
  ownKeys(t) { return Reflect.ownKeys(t); },
  getOwnPropertyDescriptor(t, k) { return Reflect.getOwnPropertyDescriptor(t, k); },
  get(t, k, r) { return r === sink ? 'ok' : t[k]; },
  set(t, k, v, r) { r[k] = v; return true; }
});
show(Reflect.ownKeys(proxy), Object.getOwnPropertyDescriptors(proxy));
show(Reflect.set(proxy, 'a', 12, sink), Reflect.get(proxy, 'a', sink), sink.a);
show(error(() => Reflect.ownKeys(new Proxy(row, {ownKeys() { return []; }}))));
show(error(() => Object.preventExtensions(new Proxy({}, {preventExtensions() { return false; }}))));
show(error(() => Reflect.isExtensible(new Proxy({}, {isExtensible() { return false; }}))));
show(Object.getOwnPropertyDescriptors('abc'));
const array = Object.seal([1, 2]);
show(Reflect.set(array, 1, 4), Reflect.set(array, 2, 5), Reflect.deleteProperty(array, 0), array);
show(Reflect.ownKeys(array), Object.getOwnPropertyDescriptors(array));
show(Object.getPrototypeOf(EvalError) === Error, Object.getPrototypeOf(new URIError()) === URIError.prototype);
show(error(() => Object.create(undefined)), error(() => Object.hasOwn(null, 'key')));
console.log('done');
