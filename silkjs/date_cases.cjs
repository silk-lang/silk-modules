function show(...args) {
  console.log(JSON.stringify(args));
}
show(typeof Date, typeof Date(), Date.length, Date.name, Date.now() > 1000000000, new Date().getTime() > 0);
for (const t of [
  0,
  -1,
  1,
  Date.UTC(2024, 1, 29, 23, 37, 12, 5),
  -62198755200000,
  -8640000000000000,
  8640000000000000,
  NaN
]) {
  const d = new Date(t);
  show(
    d,
    d instanceof Date,
    Number(d),
    +d,
    d.valueOf(),
    d.toJSON(),
    d.getTime(),
    d.getUTCFullYear(),
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
    d.getTimezoneOffset()
  );
  show(
    d.toUTCString(),
    d.toDateString(),
    Object.prototype.toString.call(d),
    d.toGMTString === d.toUTCString
  );
  const c = structuredClone(d);
  show(c, c !== d, c instanceof Date, d - d, new Date(d));
}
const d = new Date(2019, 13, -1, 33, 58, 14, 900);
show(d, d.getFullYear(), d.getMonth(), d.getDate(), d.getDay());
show(d.setUTCHours(1, 2, 3), d, d.setUTCDate(-2), d.toISOString());
show(d.setUTCFullYear(23, 0, 1), d.toISOString());
show(d.setUTCMinutes(33, 22, 111), d);
show(d.setTime(NaN), d.toJSON());
show(d.setUTCFullYear(2024), d);
for (const s of [
  '',
  '1999',
  '2000-02-29',
  '2001-02-29',
  '2017-09-22T12:44:55+01:30',
  'Fri, 22 Sep 2017 16:37:38 GMT',
  'Jan 1 2000',
  'Sat Jan 1 2000 00:00:00 GMT+0200',
  '2024-02-01T12:00',
  '2024-06-01T12:00',
  '2019-07-01T00:00:00Z',
  '+275760-09-13T00:00:00.000Z',
  '-271821-04-20T00:00:00.000Z'
])
  show(s, Date.parse(s));
for (const fn of [
  () => new Date(NaN).toISOString(),
  () => Date.prototype.getTime.call({}),
  () => new Date(Symbol()),
  () => new Date(1n)
])
  try {
    show(fn());
  } catch (e) {
    show(e.name);
  }
for (const method of [
  'getFullYear',
  'getMonth',
  'getDate',
  'getHours',
  'getMinutes',
  'getSeconds',
  'getMilliseconds',
  'getDay',
  'getYear',
  'valueOf',
  'getTime',
  'getTimezoneOffset',
  'toISOString',
  'toUTCString',
  'toJSON'
]) {
  const d = new Date(1609459200123);
  show(method, Date.prototype[method].name, Date.prototype[method].length, d[method]());
}
for (const method of [
  'setFullYear',
  'setMonth',
  'setDate',
  'setHours',
  'setMinutes',
  'setSeconds',
  'setMilliseconds'
]) {
  for (const operation of [method, method.replace('set', 'setUTC')]) {
    const d = new Date('1999-12-31T23:59:58.987Z');
    const n = d[operation].length;
    show(operation, n, d[operation](method === 'setFullYear' ? 2000 : 0, 1, 2, 3), d.toISOString());
  }
}
for (const row of [
  [2024, 2, 10, 2, 30],
  [2024, 2, 31, 2, 30],
  [2024, 9, 27, 2, 30],
  [2024, 10, 3, 1, 30]
]) {
  const date = new Date(...row);
  show(row, date, date.getTimezoneOffset());
}
class Instant extends Date {}
const time = new Instant(123);
show(
  time instanceof Date,
  time instanceof Instant,
  time.getTime(),
  Object.getPrototypeOf(time) === Instant.prototype
);
const clone = structuredClone(time);
show(clone.getTime(), clone instanceof Date, clone instanceof Instant);
for (const primitive of [true, false, 3.25, -0, 'foo', -123456789012345678901234567890n]) {
  const box = Object(primitive),
    copy = structuredClone(box);
  show(
    Object.prototype.toString.call(box),
    box !== copy,
    typeof copy.valueOf(),
    Object.is(copy.valueOf(), primitive)
  );
}
const payload = {
  [Symbol.toPrimitive](hint) {
    return hint === 'default' ? '2024-02-29' : 'bogus';
  }
};
show(new Date(payload));
show(Reflect.apply(Date.UTC, null, [2000, 0, 1, 0, 0, 0, 99]));
console.log('done');
