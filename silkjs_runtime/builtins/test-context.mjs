import {test,getTestContext} from 'node:test'
import {strictEqual} from 'node:assert'
test('await & report',async t=>{
  strictEqual(getTestContext(),t)
  await Promise.resolve()
  strictEqual(getTestContext(),t)
})
test.skip('skipped',()=>{throw new Error('called')})
