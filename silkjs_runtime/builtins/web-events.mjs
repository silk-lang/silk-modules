import assert from 'node:assert/strict'
import { hrtime } from 'node:process'
import { aborted, transferableAbortController } from 'node:util'
import { getEventListeners } from 'node:events'

assert.equal(typeof EventSource, 'function')
assert.equal(typeof hrtime.bigint(), 'bigint')
const a = hrtime()
const b = hrtime(a)
assert.ok(b[0] >= 0 && b[1] >= 0 && b[1] < 1e9)
assert.throws(() => hrtime([0]), { code: 'ERR_OUT_OF_RANGE' })
assert.ok(performance.nodeTiming.environment <= performance.nodeTiming.bootstrapComplete)
assert.ok(performance.nodeTiming.bootstrapComplete <= performance.nodeTiming.duration)

const source = transferableAbortController()
const resource = {}
const received = structuredClone(source.signal, { transfer: [source.signal] })
const events = []
const note = event => events.push(event.type)
received.addEventListener('abort', note, { once: true })
assert.deepEqual(getEventListeners(received, 'abort'), [note])
const waiting = [aborted(received, resource), aborted(source.signal, resource)]
source.abort({ reason: 'finished' })
const [first, second] = await Promise.all(waiting)
assert.equal(first.target, received)
assert.equal(second.target, source.signal)
assert.deepEqual(received.reason, source.signal.reason)
assert.notEqual(received.reason, source.signal.reason)
assert.deepEqual(events, ['abort'])
assert.deepEqual(getEventListeners(received, 'abort'), [])
console.log('Web interfaces, high-resolution timing and abort propagation passed')
