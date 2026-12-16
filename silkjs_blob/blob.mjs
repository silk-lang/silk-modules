import { Blob as B, File as F, resolveObjectURL } from 'node:buffer';
import { openAsBlob, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ReadableStream as RS, WritableStream as WS } from 'node:stream/web';
const report = (...values) => console.log(JSON.stringify(values));
report(B === Blob, F === File, RS === ReadableStream, WS === WritableStream);

const mutable = new Uint8Array([0, 65, 66, 67, 255]);
const nested = new Blob([new DataView(mutable.buffer, 1, 2), mutable.subarray(3, 4)]);
const raw = new Blob([mutable.buffer, mutable, new Uint16Array([0x4141, 0x4242])]);
const joined = new Blob(['☃', nested, 42, '\r\nx\ry'], { type: 'TeXT/Plain', endings: 'native' });
mutable.fill(0);
report(joined.size, joined.type, await joined.text(), await nested.text(), Array.from(await raw.bytes()));
const copy = new Uint8Array(await joined.arrayBuffer());
copy.fill(99);
const independent = await joined.bytes();
independent.fill(98);
report(await joined.text(), nested.size, new Blob().size);

for (const type of [undefined, null, 'OK\tOK', 'A/B', 23, false, 'a\u007fb', 'ß']) {
  report(new Blob([], { type }).type);
}
for (const part of ['a\rb', 'a\nb', 'a\r\nb', 'a\r\rb', 'a\n\rb', '\r\n\r', '\uD800', '\uFEFFok']) {
  const value = new Blob([part], { endings: 'native' });
  report(value.size, await value.text());
}
for (const [start, end] of [[1, 7], [0, 0], [5, 1], [-4, -1], [1.5, 2.5], [3.4, 7.9], [-20, 40], [NaN, Infinity]]) {
  const slice = joined.slice(start, end, 'TEXT/PLAIN');
  report(slice.size, slice.type, Array.from(await slice.bytes()), await slice.slice(1).text());
}
const file = new File([nested, 'z'], 'A-ä.txt', { lastModified: 12345, type: 'Text/PLAIN' });
report(file.name, file.type, file.lastModified, file.size, file instanceof Blob, await file.text(), file.slice() instanceof File);
const handle = URL.createObjectURL(file);
const second = URL.createObjectURL(file);
const lookup = resolveObjectURL(handle);
report(handle.startsWith('blob:nodedata:'), handle.length, handle[28], '89ab'.includes(handle[33]), handle !== second,
  lookup instanceof Blob, lookup instanceof File, lookup === resolveObjectURL(handle), lookup.type, await lookup.text());
report(await resolveObjectURL(new URL(handle + '#frag')).text(), await resolveObjectURL(handle + '?query').text());
URL.revokeObjectURL(handle);
URL.revokeObjectURL(handle);
report(resolveObjectURL(handle) === undefined, await lookup.text(), await resolveObjectURL(second).text());
URL.revokeObjectURL(second + '#fragment');
report(resolveObjectURL(second) === undefined);
for (const action of [
  () => new Blob(null), () => new Blob({}), () => new Blob(22), () => new Blob('x'),
  () => new Blob([Symbol()]), () => new Blob([], 2), () => new Blob([], { endings: 'bad' }),
  () => new File(), () => URL.createObjectURL(123), () => URL.revokeObjectURL(),
  () => Blob.prototype.slice.call({}), () => Blob.prototype.text.call({}),
  () => joined.slice(1n), () => joined.slice(1, Symbol())
]) {
  try { await action(); report('no error'); } catch (error) { report(error.name, error.code); }
}
const split = new Blob(['a', new Uint8Array([0xf0, 0x9f]), new Uint8Array([0x98, 0x80]), 'z']);
const stream = split.textStream(), reader = stream.getReader();
let joinedText = '';
while (true) {
  const part = await reader.read();
  if (part.done) break;
  joinedText += part.value;
}
reader.releaseLock();
report(joinedText, stream.locked, await split.text());
const chunks = [];
await split.stream().pipeTo(new WritableStream({ write(chunk) { chunks.push(chunk.length); } }));
report(chunks);
const byob = joined.stream().getReader({ mode: 'byob' });
const bytes = [];
while (true) {
  const part = await byob.read(new Uint8Array(2));
  if (part.done) break;
  for (const byte of part.value) bytes.push(byte);
}
report(bytes);

const path = process.argv[2];
writeFileSync(path, 'abcdef');
const lazy = await openAsBlob(pathToFileURL(path), { type: 'TeXT/Plain' });
const slice = lazy.slice(-4, -1, 'TEXT/X');
const compound = new Blob(['[', lazy, ']']);
report(lazy instanceof Blob, lazy.type, lazy.size, await lazy.text(), Array.from(await lazy.bytes()));
report(slice.type, await slice.text(), await compound.text());
const borrowed = lazy.stream().getReader({ mode: 'byob' });
report(Array.from((await borrowed.read(new Uint8Array(3))).value));
await borrowed.cancel();
writeFileSync(path, 'changed size');
for (const item of [lazy, slice, compound]) {
  try { await item.text(); report('stale'); } catch (error) { report(error.name); }
}
for (const opts of [null, { type: 1 }]) {
  try { await openAsBlob(path, opts); report('no error'); } catch (error) { report(error.code); }
}

const handles = [];
for (let i = 0; i < 128; i++) handles.push(URL.createObjectURL(new Blob([String(i)])));
for (let i = 0; i < 128; i += 2) URL.revokeObjectURL(handles[i]);
let total = 0;
for (const key of handles) {
  const blob = resolveObjectURL(key);
  if (blob) total += Number(await blob.text());
  URL.revokeObjectURL(key);
}
report(total);
let unicode = '';
for await (const text of split.textStream()) unicode += text;
report(unicode, Object.prototype.toString.call(file), Object.prototype.toString.call(nested));
const memory = new Blob([Buffer.alloc(131072), 'ok']);
const lengths = [];
for await (const chunk of memory.stream()) lengths.push(chunk.byteLength);
report(lengths);
writeFileSync(path, Buffer.alloc(200000, 97));
const big = await openAsBlob(path);
const sizes = [];
for await (const chunk of big.stream()) sizes.push(chunk.byteLength);
report(sizes, await big.slice(65535, 65538).text());
for (let i = 0; i < 64; i++) {
  const cancel = big.stream().getReader();
  await cancel.read();
  await cancel.cancel();
}
const active = big.stream().getReader();
report((await active.read()).value.length);
writeFileSync(path, 'changed');
try { await active.read(); report('stale'); } catch (error) { report(error.name); }
