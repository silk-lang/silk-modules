// Adapted from js_collection_tests.silk. Run with the runtime CLI.
function check(ok,msg){ if (!ok) throw new Error(msg) }
function caught(fn){ try { fn() } catch(e) { return e.name || e } return 'ok' }

const map=new Map([[1,10],[2,20],[3,30]]), it=map.keys()
check(it.next().value===1,'first')
map.delete(1); map.delete(2); map.set(1,11)
check(it.next().value===3,'deleted cursor')
map.clear(); map.set(4,44)
check(it.next().value===4&&it.next().done,'clear and reinsert')
map.set(5,55)
check(it.next().done,'permanently exhausted')

const keys=new Map(), str=['ab','c'].join(''), big=BigInt('123456789012345678901234567890')
keys.set('abc',0).set(str,1)
keys.set(big,0).set(BigInt('123456789012345678901234567890'),2)
keys.set(-0,0).set(0,3)
keys.set(0/0,0).set(Math.sqrt(-1),4)
check(keys.size===4&&keys.get('abc')===1&&keys.get(big)===2&&keys.get(-0)===3&&keys.get(NaN)===4,'same value zero')

const live=new Map([[1,10],[2,20]]), visited=[]
live.forEach((v,k,m)=>{
  check(m===live&&v===k*10,'receiver')
  visited.push(k)
  if(k===1){m.delete(2);m.set(3,30)}
  if(k===3){m.clear();m.set(5,50)}
})
check(visited.join()==='1,3,5'&&live.size===1&&live.get(5)===50,'forEach')

const insert=new Map([[1,10]])
const result=insert.getOrInsertComputed(-0,key=>{
  check(Object.is(key,0),'zero normalization')
  insert.set(key,90).set(3,30)
  return 99
})
check(result===99&&insert.get(0)===99&&[...insert.keys()].join()==='1,3,0','computed reentry')

const saved=Map.prototype.set
for(const mode of [0,1,2,3]){
  let adds=0,closes=0,pulls=0
  Map.prototype.set=function(k,v){
    adds++
    if(mode===2)throw 707
    return saved.call(this,k,v)
  }
  const input={[Symbol.iterator](){return this},next(){
    pulls++
    if(pulls===2&&mode===3)throw 707
    return {value:pulls===2&&mode===1?7:[pulls,pulls*10],done:pulls===4}
  },return(){closes++;throw 909}}
  const status=caught(()=>{new Map(input)})
  Map.prototype.set=saved
  if(mode===0)check(status==='ok'&&adds===3&&pulls===4&&closes===0,'adder')
  if(mode===1)check(status==='TypeError'&&pulls===2&&closes===1,'entry validation')
  if(mode===2)check(status===707&&pulls===1&&closes===1,'adder error')
  if(mode===3)check(status===707&&pulls===2&&closes===0,'next error')
}

const lhs=new Set([1,2,3])
for(const size of [2,3]){
  const other={size,has(k){return k===2||k===4},keys(){let i=0;return {next(){return {done:i>=3,value:[2,2,4][i++]}}}}}
  check([...lhs.intersection(other)].join()==='2','intersection')
  check([...lhs.difference(other)].join()==='1,3','difference')
  check([...lhs.symmetricDifference(other)].join()==='1,3,4','symmetric difference')
  check([...lhs.union(other)].join()==='1,2,3,4','union')
  check(!lhs.isSubsetOf(other)&&!lhs.isSupersetOf(other)&&!lhs.isDisjointFrom(other),'predicates')
}
const changing={size:5,has(k){lhs.add(4);return k===4},keys(){throw 707}}
check([...lhs.intersection(changing)].join()==='4','live membership')
const bad={size:1,has(){throw 808},keys(){return {next(){throw 707}}}}
check(caught(()=>lhs.intersection(bad))===707,'iterator error')
check(!lhs.isSubsetOf(bad),'subset size')
bad.size=10
check(!lhs.isSupersetOf(bad),'superset size')

const grouped=Map.groupBy([2,2,4],x=>x%2)
check(grouped.size===1&&grouped.get(0).join()==='2,2,4','groupBy')
const props=Object.groupBy(['a','b','c'],(x,i)=>i===1?'x':'__proto__')
check(Object.getPrototypeOf(props)===null&&props.__proto__.join()==='a,c'&&props.x[0]==='b','object grouping')
for(const table of [new Map(),new WeakMap()]){
  const k={},k2={}
  check(table.getOrInsert(k,11)===11&&table.getOrInsert(k,99)===11,'insert once')
  table.set(k2,20)
  check(table.getOrInsertComputed(k2,()=>{throw 4})===20,'callback skipped')
  check(caught(()=>table.getOrInsertComputed(k2,42))==='TypeError','callback validation')
}
check(Map[Symbol.species]===Map&&Set[Symbol.species]===Set,'species')
const species=Object.getOwnPropertyDescriptor(Map,Symbol.species).get, receiver={}
check(species.call(receiver)===receiver,"species accessor")
const brandedMap=new Map([[1,2]]),brandedSet=new Set([1])
for(const [prototype,wrong] of [[Map.prototype,brandedSet],[Set.prototype,brandedMap]]) {
  for(const key of ['has','delete','keys','values','entries','forEach','clear',Symbol.iterator]){
    check(caught(()=>prototype[key].call(wrong,1))==='TypeError','receiver brand '+String(key))
  }
  check(caught(()=>Object.getOwnPropertyDescriptor(prototype,'size').get.call(wrong))==='TypeError','size receiver')
  check(Reflect.ownKeys(wrong).length===0,'state is hidden')
}
check(caught(()=>Map.prototype.get.call(brandedSet,1))==='TypeError','get receiver')
check(caught(()=>Map.prototype.set.call(brandedSet,1,3))==='TypeError','set receiver')
check(caught(()=>Set.prototype.add.call(brandedMap,2))==='TypeError','add receiver')
let traps=0
const wrapped=new Proxy(brandedMap,{get(){traps++}})
check(caught(()=>Map.prototype.has.call(wrapped,1))==='TypeError'&&traps===0,'no receiver trap')
check(brandedMap.get(1)===2&&brandedSet.size===1,'wrong receivers cannot mutate')
check(brandedMap.entries===brandedMap[Symbol.iterator]&&brandedSet.keys===brandedSet.values&&brandedSet.values===brandedSet[Symbol.iterator],'iteration aliases')
console.log('collections passed')
