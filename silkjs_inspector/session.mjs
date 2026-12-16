import inspector, { Session } from 'node:inspector'
import { Session as Promised } from 'inspector/promises'
import { Script, compileFunction } from 'node:vm'
import assert from 'node:assert/strict'
assert.equal(process.features.inspector,true)
assert.equal(inspector.url(),undefined)
assert.throws(()=>inspector.waitForDebugger(),{code:'ERR_INSPECTOR_NOT_ACTIVE'})
const session=new Session(),promised=new Promised()
session.connect()
promised.connect()
const scripts=new Map()
session.on('Debugger.scriptParsed',({params})=>scripts.set(params.scriptId,params))
session.post('Debugger.enable')
assert.ok(scripts.size>=4)
let pauses=0,steps=0
session.on('Debugger.paused',({params})=>{
  const frame=params.callFrames[0]
  assert.equal(frame.functionName,'sample')
  const metadata=scripts.get(frame.location.scriptId)
  assert.ok(metadata.url.endsWith('session.mjs'))
  assert.equal(metadata.hash.length,64)
  session.post('Debugger.getScriptSource',{scriptId:metadata.scriptId},(e,result)=>{
    assert.ifError(e)
    assert.ok(result.scriptSource.includes('function sample'))
  })
  session.post('Debugger.evaluateOnCallFrame',{callFrameId:frame.callFrameId,expression:'x + delta'},(e,result)=>{
    assert.ifError(e)
    assert.equal(result.result.value,42+pauses)
    steps++
  })
  const evaluateFrame=(expression,throwOnSideEffect=false)=>{
    let response
    session.post('Debugger.evaluateOnCallFrame',{callFrameId:frame.callFrameId,expression,throwOnSideEffect},(e,result)=>{
      assert.ifError(e)
      response=result
    })
    return response
  }
  assert.ok(evaluateFrame('delta=10',true).exceptionDetails)
  assert.equal(evaluateFrame('delta',true).result.value,1+pauses)
  if(pauses===0)evaluateFrame('globalThis.savedFrame=()=>x+delta')
  else assert.equal(evaluateFrame('x+=3').result.value,44)
  pauses++
  session.post('Debugger.resume')
})
function sample(x){
  let delta=1
  debugger
  delta++
  debugger
  return x+delta
}
assert.equal(sample(41),46)
assert.equal(savedFrame(),46)
delete globalThis.savedFrame
assert.equal(pauses,2)
assert.equal(steps,2)
session.post('Debugger.disable')
const steppingSession=new Session()
steppingSession.connect()
const stops=[]
const urls=new Map()
steppingSession.on('Debugger.scriptParsed',({params})=>urls.set(params.url,params.scriptId))
steppingSession.on('Debugger.paused',({params})=>{
  const frame=params.callFrames[0]
  stops.push(frame.location.lineNumber)
  const action=['stepInto','stepOut','stepOver','resume'][stops.length-1]
  steppingSession.post('Debugger.'+action)
})
steppingSession.post('Debugger.enable')
const stepUrl='stepping.js'
for(const condition of ['false','missingIdentifier','a===1']){
  steppingSession.post('Debugger.setBreakpointByUrl',{url:stepUrl,lineNumber:4,condition})
}
const script=new Script([
  'function inner(a){',
  '  return a+1',
  '}',
  'let a=1',
  'a=inner(a)',
  'a=inner(a)',
  'a'
].join('\n'),{filename:stepUrl})
assert.equal(script.runInThisContext(),3)
assert.deepEqual(stops,[4,1,5,6])
let sites
steppingSession.post('Debugger.getPossibleBreakpoints',{start:{scriptId:urls.get(stepUrl),lineNumber:1},end:{lineNumber:6}},(err,data)=>{
  assert.ifError(err)
  sites=data.locations.map(site=>site.lineNumber)
})
assert.deepEqual(sites,[1,3,4,5])
steppingSession.post('Debugger.setBlackboxPatterns',{patterns:['ignored.js']})
new Script('debugger',{filename:'ignored.js'}).runInThisContext()
assert.equal(stops.length,4)
steppingSession.disconnect()
sample(7)
assert.equal(pauses,2)
const response=await promised.post('Runtime.evaluate',{expression:'Promise.resolve(6*7)',awaitPromise:true})
assert.equal(response.result.value,42)
const evaluate=expression=>promised.post('Runtime.evaluate',{expression,throwOnSideEffect:true})
globalThis.inspectorGuard={hits:0,get count(){this.hits++;return 0},get answer(){return 42},get failure(){throw 1977}}
assert.equal((await evaluate('inspectorGuard.answer')).result.value,42)
assert.equal((await evaluate('(()=>{let x=40;return eval("x+2")})()')).result.value,42)
assert.equal((await evaluate('inspectorGuard.failure')).exceptionDetails.exception.value,1977)
assert.ok((await evaluate('inspectorGuard.count')).exceptionDetails)
assert.ok((await evaluate('eval("inspectorGuard.hits=1")')).exceptionDetails)
const checkedCall=functionDeclaration=>promised.post('Runtime.callFunctionOn',{functionDeclaration,throwOnSideEffect:true,executionContextId:1,arguments:[{value:21}]})
assert.equal((await checkedCall('function(x){return x*2}')).result.value,42)
assert.ok((await checkedCall('function(){inspectorGuard.hits++}')).exceptionDetails)
assert.equal(inspectorGuard.hits,0)
const original=new Script('40+2')
const bytes=original.createCachedData()
assert.equal(new Script('40+3',{cachedData:bytes}).cachedDataRejected,true)
assert.equal(new Script('40+2',{cachedData:bytes}).cachedDataRejected,false)
assert.equal(compileFunction('return x+1',['x'])(41),42)
globalThis.inspectorProto={base:30}
const child=Object.create(inspectorProto)
child.n=5
const grandchild=Object.create(child)
grandchild.n=7
const prototypeRef=(await promised.post('Runtime.evaluate',{expression:'inspectorProto'})).result
const group='query-test'
const instances=await promised.post('Runtime.queryObjects',{prototypeObjectId:prototypeRef.objectId,objectGroup:group})
const sum=await promised.post('Runtime.callFunctionOn',{objectId:instances.objects.objectId,functionDeclaration:'function(){return this.reduce((sum,v)=>sum+v.n,0)}'})
assert.equal(sum.result.value,12)
await promised.post('Runtime.releaseObjectGroup',{objectGroup:group})
const chunks=[]
let finished=0
session.on('HeapProfiler.addHeapSnapshotChunk',({params})=>chunks.push(params.chunk))
session.on('HeapProfiler.reportHeapSnapshotProgress',({params})=>{
  if(params.finished)finished=params.done
})
session.post('HeapProfiler.enable')
session.post('HeapProfiler.takeHeapSnapshot',{reportProgress:true})
assert.ok(chunks.length>1)
assert.ok(chunks.every(chunk=>chunk.length<=65536))
const heapText=chunks.join('')
assert.equal(heapText.length,finished)
const heapData=JSON.parse(heapText)
const {node_count,edge_count,meta}=heapData.snapshot
assert.ok(node_count>0&&edge_count>0)
assert.equal(heapData.nodes.length,node_count*meta.node_fields.length)
assert.equal(heapData.edges.length,edge_count*meta.edge_fields.length)
session.post('HeapProfiler.disable')
await promised.post('Profiler.enable')
await assert.rejects(promised.post('Profiler.setSamplingInterval',{interval:1000000001}),{code:'ERR_INSPECTOR_COMMAND'})
await promised.post('Profiler.setSamplingInterval',{interval:1})
await promised.post('Profiler.start')
await promised.post('Profiler.start')
session.post('Profiler.enable')
let competing
session.post('Profiler.start',e=>competing=e)
assert.equal(competing.code,'ERR_INSPECTOR_COMMAND')
function sampledWork(n){
  let total=0
  for(let i=0;i<n;i++)total+=i
  return total
}
assert.equal(sampledWork(1000),499500)
const {profile}=await promised.post('Profiler.stop')
assert.ok(profile.samples.length>0)
assert.equal(profile.samples.length,profile.timeDeltas.length)
assert.ok(profile.nodes.some(node=>node.callFrame.functionName==='sampledWork'&&node.callFrame.url.endsWith('session.mjs')&&node.callFrame.lineNumber>0))
assert.ok(profile.endTime>=profile.startTime)
assert.equal(profile.silk.intervalMicroseconds,1)
session.post('Profiler.start')
session.post('Profiler.disable')
await promised.post('Profiler.start')
promised.disconnect()
session.disconnect()
console.log('local session passed')
