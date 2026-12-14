// Adapted from js_promise_tests.silk. The CLI checks the final marker so
// dropping a reaction or leaving a capability pending fails the test.
function check(value, expected) {
  if (value !== expected) throw new Error(value + ' != ' + expected)
}
function caught(fn) {
  try { fn() } catch (e) { return e.name || e }
  throw new Error('call did not throw')
}
async function error(p) {
  try { await p } catch (e) { return e }
  throw new Error('promise did not reject')
}
async function firstSettlement() {
  check(await new Promise((ok, bad) => { ok(41); bad(42); throw 43 }), 41)
  let calls = 0
  const p = new Promise((ok, bad) => {
    ok({then(r, j) { calls++; r(41); j(42); throw 43 }})
    bad(44)
  })
  check(calls, 0)
  check(await p, 41)
  check(calls, 1)
  check(await error(Promise.resolve({then(r, j) { j(41); r(42) }})), 41)
  const pair = Promise.withResolvers()
  Object.freeze(pair.promise)
  pair.resolve(pair.promise)
  check((await error(pair.promise)) instanceof TypeError, true)
}
async function combinators() {
  const delayed = Promise.withResolvers()
  const both = Promise.all([delayed.promise, 22])
  delayed.resolve(11)
  check((await both).join(), '11,22')
  const rows = await Promise.allSettled([11, Promise.reject(22)])
  check(rows[0].status + rows[0].value, 'fulfilled11')
  check(rows[1].status + rows[1].reason, 'rejected22')
  class Repeated extends Promise {
    static resolve(v) { return {then(r, j) {r(v);j(42);r(0)}} }
  }
  const dict = await Repeated.allSettledKeyed({x:31, y:31})
  check(Object.getPrototypeOf(dict), null)
  check(dict.x.value + dict.y.value, 62)
  const key = Symbol('key')
  const source = {get a() { delete this.b; return 11 }, b:22, [key]:33}
  const out = await Promise.allKeyed(source)
  check(Object.getPrototypeOf(out), null)
  check(out.a + out[key], 44)
  check('b' in out, false)
  const empty = await error(Promise.any([]))
  check(empty instanceof AggregateError, true)
  check(empty.errors.length, 0)
  const reasons = await error(Promise.any([Promise.reject(11), Promise.reject(22)]))
  check(reasons instanceof AggregateError, true)
  check(reasons.errors.join(), '11,22')
}
async function close() {
  class Bad extends Promise { static resolve() { throw 707 } }
  for (const mode of [0, 1, 2]) {
    let count = 0
    const list = {
      [Symbol.iterator]() { return this },
      next() { if (mode === 2) throw 707; return {value:41, done:false} },
      return() { count++; if (mode === 1) throw 708; return {} }
    }
    check(await error(Bad.all(list)), 707)
    check(count, mode === 2 ? 0 : 1)
  }
}
async function finallyAndTry() {
  let waited = false
  check(await Promise.resolve(41).finally(() => Promise.resolve().then(() => { waited = true })), 41)
  check(waited, true)
  check(await error(Promise.reject(41).finally(() => 11)), 41)
  check(await error(Promise.reject(41).finally(() => { throw 707 })), 707)
  check(await error(Promise.try(() => { throw 707 })), 707)
  const pair = Promise.withResolvers()
  pair.resolve(61)
  pair.reject(0)
  check(await pair.promise, 61)
}
async function species() {
  class Sub extends Promise {}
  const p = Promise.resolve(41)
  p.constructor = {[Symbol.species]:Sub}
  const child = p.then()
  check(child instanceof Sub, true)
  check(await child, 41)
  p.constructor = {[Symbol.species]:function Custom(init) {
    const cap = Promise.withResolvers()
    init(cap.resolve, cap.reject)
    cap.promise.custom = true
    return cap.promise
  }}
  const own = p.then()
  check(own.custom, true)
  check(await own, 41)
  p.constructor = {[Symbol.species]:function Duplicate(init) {
    init(() => {}, () => {})
    init(() => {}, () => {})
  }}
  check(caught(() => p.then()), 'TypeError')
  p.constructor = {get [Symbol.species]() { throw 707 }}
  check(caught(() => p.then()), 707)
}
async function run() {
  await firstSettlement()
  await combinators()
  await close()
  await finallyAndTry()
  await species()
  console.log('promises passed')
}
run().catch(e => queueMicrotask(() => { throw e }))
