'use strict'
// Native and Node should agree on the wire bytes, including view boundaries,
// sparse array keys, supplementary Unicode and cyclic object references.
const v8 = require('node:v8')
const cycle = { b: 'λ', arr: [2.3, -1, 0, 1.2, '👍'], re: /p[ac]t/gi }
cycle.self = cycle
for (const item of [
  null, undefined, false, true, 'abc', 'café', '𐐀', 42, -1, -0, NaN, 1.25, -123456789012345n,
  Uint8Array.from([0, 240, 1]), Buffer.from('native'), new Float32Array([1, .2, -1]),
  new DataView(new Uint8Array([3, 1, 4]).buffer), new Set([3, 'q']), new Map([[1, 2]]),
  /abc/g, new Date(12345678), { alpha: 'x', beta: 42 }, [1, , 3], cycle,
]) {
  const bytes = v8.serialize(item)
  const copy = v8.deserialize(bytes)
  if (item === cycle && copy.self !== copy) throw new Error('Cycle was not preserved')
  console.log(bytes.toString('hex'))
}
