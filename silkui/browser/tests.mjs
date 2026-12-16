// Exercise the asynchronous readback ABI independently of the GPU adapter.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { instantiate } from '../../fonts/wasm/runtime.mjs'

const guest = await instantiate(readFile(process.argv[2]))
const start = index => guest('sample_start', [], [index])
const poll = (id, data) => guest('sample_poll', data ? [data] : [], [id])
const drop = id => guest('sample_drop', [], [id])
assert.equal(start(8).status, 0)
assert.equal(poll(0).status, -1)
let prev = 0
for (let index = 0; index < 8; index++) {
  const { status: id, outputs } = start(index)
  assert.ok(id && id !== prev)
  const slots = new Map(outputs)
  const [width, height] = new Uint32Array(slots.get(0).buffer)
  assert.equal(width, 360)
  assert.equal(height, [470, 440, 440, 300][index % 4])
  assert.equal(new Uint32Array(slots.get(4).buffer)[0], Number(index >= 4))
  const cpu = slots.get(2)
  assert.equal(cpu.length, width * height * 4)
  assert.ok(!slots.has(1))
  assert.deepEqual(start(3), { status: 0, outputs: [] })
  drop(prev)
  assert.equal(poll(prev).status, -1)
  const stride = Math.ceil(width / 64) * 256
  const mapped = new Uint8Array(stride * height).fill(0xa5)
  for (let y = 0; y < height; y++) {
    const row = mapped.subarray(y * stride, y * stride + width * 4)
    row.set(cpu.subarray(y * width * 4, (y + 1) * width * 4))
    if (index >= 4) {
      for (let x = 0; x < row.length; x += 4) {
        const red = row[x]
        row[x] = row[x + 2]
        row[x + 2] = red
      }
    }
  }
  assert.deepEqual(poll(id, mapped), { status: 1, outputs: [[1, cpu]] })
  assert.deepEqual(poll(id), { status: 1, outputs: [] })
  drop(id)
  assert.equal(poll(id).status, -1)
  prev = id
}
