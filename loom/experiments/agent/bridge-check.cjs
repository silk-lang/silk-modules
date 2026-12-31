// Contracts that require real DOM identity and asynchronous event delivery.
const {chromium} = require('playwright')
const {readFileSync} = require('node:fs')
const assert = require('node:assert/strict')

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const page = await browser.newPage()
    await page.setContent('<main><button type="button" data-loom-agent="button">Commit</button></main>')
    await page.addScriptTag({type:'module',content:readFileSync('../../agent.mjs','utf8')+'\nwindow.make=createLoomAgent'})
    await page.waitForFunction(() => window.make)
    const result = await page.evaluate(async () => {
      const button = document.querySelector('button')
      let calls = 0
      button.onclick = () => calls++
      const run = (agent,ref='Commit') => agent.act({steps:[{ref,action:'press'}]})
      const guarded = make({allow:async () => {
        button.dataset.agentKey = 'another-row'
        return true
      }})
      const staleApproval = await run(guarded)
      const agent = make()
      const ref = agent.snapshot()[0].ref
      button.dataset.agentKey = 'recycled'
      const staleRef = await run(agent,ref)
      const slow = make({timeout:50})
      button.onclick = () => slow.waitUntil(new Promise(() => {}))
      const first = run(slow)
      const conflict = await run(slow)
      const expired = await first
      button.onclick = null
      const next = await run(slow)

      const picker = document.createElement('div')
      picker.dataset.loomAgent = 'picker'
      document.body.append(picker)
      const unbind = agent.bind(picker, {
        read:()=>({value:'initial'}),
        query:async () => ({total:1,items:[{label:'Private record',value:'1'}]}),
        actions:{select:{args:['number'],run:()=>calls++}}
      })
      const key = agent.snapshot()[1].ref
      const invalid = await agent.act({steps:[{ref:key, action:'select',args:['1']}]})
      const requested = agent.query({within:key})
      picker.dataset.agentHidden = ''
      const hidden = await requested
      delete picker.dataset.agentHidden
      unbind()
      const removed = agent.snapshot().length
      const list = document.createDocumentFragment()
      for (let i=0;i<105;i++) {
        const clone = button.cloneNode()
        clone.textContent = 'Button ' + i
        list.append(clone)
      }
      document.body.append(list)
      const end = agent.snapshot().at(-1)
      const last = await agent.query({from:end.from})
      return {calls,staleApproval,staleRef,conflict,expired,next,invalid,hidden,removed,end,last:last.length}
    })
    assert.equal(result.calls,0)
    for (const k of ['staleApproval','staleRef','conflict','expired','invalid']) assert.equal(result[k].ok,false,k)
    assert.match(result.expired.error.message,/Timed out/)
    assert.equal(result.next.ok,true)
    assert.deepEqual(Object.keys(result.hidden),['error'])
    assert.equal(result.removed,1)
    assert.deepEqual(result.end,{component:'more',from:100,more:6})
    assert.equal(result.last,6)
    console.log('Approval, key reuse, timeout, overlap, paging, privacy and custom binding checks passed.')
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e); process.exitCode=1})
