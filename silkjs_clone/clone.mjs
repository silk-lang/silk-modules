import {
  MessageChannel,
  receiveMessageOnPort,
  markAsUncloneable,
  markAsUntransferable,
  isMarkedAsUntransferable
} from 'node:worker_threads';
function show(...s) {
  console.log(JSON.stringify(s));
}
const x = { a: 1 };
x.self = x;
const z = structuredClone([x, x]);
show(z[0].a, z[0] === z[1], z[0].self === z[0], z[0] !== x);
const value = { x, newMap: new Map([[x, 'ok']]), s: new Set([x]), u: undefined };
value.self = value;
const t = structuredClone(value);
show(t.self === t, t.newMap.get(t.x), t.s.has(t.x), Object.keys(t).sort());
const b = new ArrayBuffer(12, { maxByteLength: 48 }),
  view = new Uint16Array(b, 2);
view[0] = 123;
const c = structuredClone({ b, view }, { transfer: [b] });
show(
  b.byteLength,
  b.detached,
  view.length,
  c.b.byteLength,
  c.b.maxByteLength,
  c.view.buffer === c.b,
  c.view[0],
  c.view.byteOffset
);
c.b.resize(24);
show(c.view.length);
const f = new File(['hi'], 'test', { type: 'Text/Plain', lastModified: 7 });
const d = structuredClone(f);
show(d.name, d.lastModified, d.type, await d.text());
const shared = new SharedArrayBuffer(8),
  v = new Uint8Array(shared);
const w = structuredClone({ shared, v });
w.v[3] = 8;
show(shared !== w.shared, w.shared === w.v.buffer, v[3], w.v[3], w.shared.growable);
for (const fn of [
  () => structuredClone(Symbol()),
  () => structuredClone(() => {}),
  () => structuredClone(new WeakSet()),
  () => structuredClone(new URL('https://a')),
  () => structuredClone(2, { transfer: [42] })
])
  try {
    show(fn());
  } catch (e) {
    show(e.name, e.code, e instanceof DOMException, e instanceof Error);
  }
// Transfer accepts any iterable and does not invoke the iterator a second time.
function iterable(values) {
  let calls = 0;
  return {
    [Symbol.iterator]() {
      if (++calls !== 1) throw new Error('Transfer iterator reused');
      let pos = 0;
      return {
        next() {
          return pos === values.length ? { done: true } : { done: false, value: values[pos++] };
        }
      };
    }
  };
}
const streams = {
  read: new ReadableStream({
    start(c) {
      c.enqueue(7);
      c.close();
    }
  }),
  write: new WritableStream()
};
const moved = structuredClone(streams, { transfer: iterable([streams.read, streams.write]) });
show(streams.read.locked, streams.write.locked, moved.read.locked, moved.write.locked);
show(structuredClone({}, { transfer: iterable([]) }));
const reader = moved.read.getReader();
show((await reader.read()).value, (await reader.read()).done);
await moved.write.close();
const a = new ArrayBuffer(8);
for (const bad of [
  [a, a],
  [a, {}],
  [a, shared],
  [a, new Uint8Array(a)]
]) {
  try {
    structuredClone(42, { transfer: bad });
  } catch (e) {
    show(e.name, a.byteLength);
  }
}
try {
  structuredClone(
    {
      a,
      get bad() {
        throw new Error('expected');
      }
    },
    { transfer: [a] }
  );
} catch (e) {
  show(e.message, a.byteLength);
}
const hidden = {};
Object.defineProperty(hidden, 'field', { value: 42, enumerable: false });
hidden[Symbol()] = () => {};
show(Object.keys(structuredClone(hidden)));
const origin = new TypeError('outer', { cause: { x: 1 } });
const err = structuredClone(origin);
show(err instanceof TypeError, err instanceof Error, err.message, err.cause.x, err.cause !== origin.cause);
const data = new ArrayBuffer(12, { maxByteLength: 24 });
const pair = structuredClone([
  new DataView(data, 2),
  new Uint32Array(data),
  data,
  new Uint32Array(data, 0, 1)
]);
pair[2].resize(16);
show(
  pair[0].byteLength,
  pair[1].length,
  pair[3].length,
  pair[0].buffer === pair[2],
  pair[1].buffer === pair[2]
);
const bytes = Buffer.from('abc');
const converted = structuredClone(bytes);
show(converted instanceof Uint8Array, Buffer.isBuffer(converted), converted[0], converted[2]);
const grow = new SharedArrayBuffer(2, { maxByteLength: 10 });
const other = structuredClone(grow);
other.grow(5);
show(grow.byteLength, other.byteLength, other.maxByteLength);
const { port1, port2 } = new MessageChannel();
port1.postMessage({ x: 1 });
const dest = structuredClone(port2, { transfer: [port2] });
show(receiveMessageOnPort(dest).message.x, receiveMessageOnPort(dest) === undefined);
dest.postMessage({ a }, [a]);
show(a.byteLength, receiveMessageOnPort(port1).message.a.byteLength);
port1.close();
dest.close();
const pinned = new ArrayBuffer(8);
markAsUntransferable(pinned);
try {
  structuredClone(pinned, { transfer: [pinned] });
} catch (e) {
  show(isMarkedAsUntransferable(pinned), e.name, pinned.byteLength);
}
const blocked = { x };
markAsUncloneable(blocked);
try {
  structuredClone({ blocked });
} catch (e) {
  show(e.name);
}
const named = [];
named[2] = 5;
named.x = 2;
Object.defineProperty(named, 'q', {
  enumerable: true,
  get() {
    return 9;
  }
});
const clone = structuredClone(named);
show(Object.keys(clone), clone.q, clone.x, clone.length, 0 in clone);
const recursive = new Error('outer');
recursive.cause = recursive;
const error = structuredClone(recursive);
show(error.message, error === error.cause, Object.keys(error));
const proto = structuredClone(JSON.parse('{"__proto__":{"ok":true}}'));
show(Object.keys(proto), proto.ok === undefined, proto.__proto__.ok);
const detached = new ArrayBuffer(0);
const old = new Uint8Array(detached);
structuredClone(null, { transfer: [detached] });
for (const value of [detached, old, new Proxy({}, {}), Promise.resolve(7)]) {
  try {
    structuredClone(value);
  } catch (e) {
    show(e.name, e.code);
  }
}
console.log('done');
