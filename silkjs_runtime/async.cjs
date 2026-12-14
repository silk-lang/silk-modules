// Exercise observable scheduling across a suspended frame and a queued
// series of async generator operations. A pending promise cannot pass.
function check(value, expected) {
  if (value !== expected) throw new Error(value + ' != ' + expected)
}
const order = []
function record(value) { order.push(value) }
async function steps() {
  record('start')
  try {
    await 1
    record('one')
    await Promise.reject('bad')
  } catch (e) {
    record(e)
  } finally {
    record('done')
  }
}
function fail() { throw new Error('parameter') }
async function defaults(x = fail()) { return await x }
async function direct(x = fail()) { return x }
async function* pending() {
  try {
    const next = yield await Promise.resolve(2)
    yield next
  } finally {
    await 0
    record('cleanup')
  }
}
async function run() {
  const started = steps()
  record('after')
  queueMicrotask(() => record('checkpoint'))
  await started
  check(order.join(','), 'start,after,one,checkpoint,bad,done')
  for (const fn of [defaults, direct]) {
    const result = fn()
    check(result instanceof Promise, true)
    check(await result.catch(e => e.message), 'parameter')
  }
  const owner = {
    x: 9,
    call(value) {
      const add = async () => { await 0; return this.x + arguments[0] }
      return add()
    }
  }
  check(await owner.call(4), 13)
  const it = pending()
  const first = it.next()
  const next = it.next(7)
  const end = it.return(Promise.resolve(11))
  const closed = it.next()
  check((await first).value, 2)
  check((await next).value, 7)
  check((await end).value, 11)
  check((await closed).done, true)
  check(order[order.length - 1], 'cleanup')
  console.log('async passed')
}
run().catch(e => queueMicrotask(() => { throw e }))
