// Exercise bundle patterns encountered by the upstream React workload.
const getter = Object.create(null)
const source = { x: 1, y: 2, z: 3 }
for (const k of Object.getOwnPropertyNames(source))
  Object.defineProperty(getter, k, { get: () => source[k], enumerable: true })
console.log(getter.x, getter.y, getter.z, Object.getOwnPropertyDescriptor(getter,'x').enumerable)
const key = Symbol.for('set-member')
const map = new Map([[NaN,'n'],[-0,'zero'],[key,'k']])
console.log(map.has(NaN),map.get(0),map.get(Symbol.for('set-member')),Symbol.keyFor(key))
map.delete(NaN)
console.log(map.size, [...map.values()].join(','))
const set = new Set([1, 2, 1, 3])
const values=[]
set.forEach(v => {
  if(v === 1)set.delete(2)
  if(v === 3)set.add(4)
  values.push(v)
})
console.log(values.join(','),set.size)
const weak = new WeakMap([[source,getter]])
console.log(weak.get(source).z,weak.has({}),weak.delete(source))
class Base {
  constructor(n) { this.n=n }
  sum(x) { return x+this.n }
}
class Derived extends Base {
  doubled=this.n*2
  constructor(n) { super(n+1) }
  sum(x) { return super.sum(x)+this.doubled }
}
const instance=new Derived(3)
console.log(instance.sum.bind(instance,6)(),instance instanceof Base)
const parts = ['a2','b1','a1','b2']
console.log(parts.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).join(','))
console.log('hello'.replaceAll('l','L'), 'abc'.replace(/b/,x=>x+x))
console.log('one<2>three<4>'.replace(/<(\d+)>/g,'[$1]'))
console.log('a=1&b=2'.split(/[=&]/).join(','), 'abc123'.search(/\d+/))
const re=/([a-z])(\d)/gi
const a=re.exec('a1Z7')
console.log(a.join(','),a.index,re.lastIndex,re.test('a1Z7'),re.lastIndex,re.test('a1Z7'),re.lastIndex)
console.log('ab=1;cd=2'.match(/[a-z]+/g).join(','))
console.log('ab=1;cd=2'.replace(/(\w+)=(\d)/g,(_,name,n,pos)=>name+pos+n))
const cleanup=[]
function exit() { try { try { return 7 } finally { cleanup.push('inner') } } finally { cleanup.push('outer') } }
loop:for (let i=0;i<6;i++) {
  try {
    if(i===2)break loop
    continue loop
  } finally { cleanup.push(i) }
}
console.log(exit(),cleanup.join(','))
const large=new Map()
const keys=[]
for(let i=0;i<513;i++){
  const k=i%3===0?i:i%3===1?'str'+i:{i}
  keys.push(k)
  large.set(k,i)
}
for(let i=0;i<513;i+=3)large.delete(keys[i])
for(let i=0;i<513;i+=6)large.set(keys[i],-i)
large.set(NaN,17).set(-0,23).set(1n,8).set(source,42).set(key,5)
console.log(large.size,large.get(NaN),large.get(0),large.get(1n),large.get(source),large.get(key))
console.log(keys.reduce((n,k)=>n+(large.has(k)?large.get(k):1000),0))
const it=large.values()
console.log(it.next().value)
large.clear()
large.set('new',101)
console.log(large.size,it.next().value,[...large.keys()].join(),large.has(key))
const rolling=new Set()
for(let i=0;i<129;i++)rolling.add(i)
const stream=rolling.keys()
console.log(stream.next().value,stream.next().value)
for(let i=0;i<101;i++)rolling.delete(i)
console.log(stream.next().value)
for(let i=0;i<101;i++)rolling.add(i)
console.log(stream.next().value,[...stream].length,rolling.size)
rolling.forEach(key=>{if(key===101){rolling.clear();rolling.add(1000)}})
console.log([...rolling].join())
