// Check reachability across a real event-loop turn. There are three
// otherwise unreachable objects and a live closure over the grandparent.
function outer() {
  const keep = { value: 22 }
  const unused = {}
  function middle() {
    const resource = {}
    globalThis.readOuter = () => keep.value
    return new WeakRef(resource)
  }
  return [middle(), new WeakRef(unused)]
}
function fromArgument(value) {
  globalThis.noCapture = () => 42
  return new WeakRef(value)
}
function fromEval() {
  const data = { value: 3 }
  return () => eval('data.value')
}
function fromMapped(value) {
  const alias = arguments
  return () => alias[0].value
}
const refs = outer()
refs.push(fromArgument({}))
const readEval = fromEval()
const readMapped = fromMapped({ value: 14 })
setTimeout(() => {
  gc()
  setTimeout(() => {
    if (!refs.every(ref => ref.deref() === undefined)) throw Error('retained unused binding')
    console.log(readOuter(), noCapture(), readEval(), readMapped())
  }, 5)
}, 5)
