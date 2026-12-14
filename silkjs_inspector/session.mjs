import inspector, { Session } from 'node:inspector'
import { Session as Promised } from 'inspector/promises'
import { Script, compileFunction } from 'node:vm'
import assert from 'node:assert/strict'
assert.equal(process.features.inspector,true)
assert.equal(inspector.url(),undefined)
assert.throws(()=>inspector.open(0),{code:'ERR_INSPECTOR_NOT_ACTIVE'})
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
assert.equal(sample(41),43)
assert.equal(pauses,2)
assert.equal(steps,2)
session.post('Debugger.disable')
sample(7)
assert.equal(pauses,2)
const response=await promised.post('Runtime.evaluate',{expression:'Promise.resolve(6*7)',awaitPromise:true})
assert.equal(response.result.value,42)
const original=new Script('40+2')
const bytes=original.createCachedData()
assert.equal(new Script('40+3',{cachedData:bytes}).cachedDataRejected,true)
assert.equal(new Script('40+2',{cachedData:bytes}).cachedDataRejected,false)
assert.equal(compileFunction('return x+1',['x'])(41),42)
promised.disconnect()
session.disconnect()
console.log('local session passed')
