// Run the same native control workloads with either bridge build.
const {chromium} = require('playwright')
const fs = require('node:fs')
const assert = require('node:assert/strict')

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const page = await browser.newPage()
    const source = fs.readFileSync(process.argv[2] || '../../agent.mjs','utf8')
    await page.setContent('<main><label>Owner<select data-loom-agent="select"></select></label><button type="button" data-loom-agent="button">Save</button></main>')
    await page.addScriptTag({type:'module', content:source+'\nwindow.make = createLoomAgent'})
    await page.waitForFunction(() => window.make)
    const report = await page.evaluate(async () => {
      const select = document.querySelector('select')
      const button = document.querySelector('button')
      const agent = make()
      const results = []
      for (const n of [10,1000,10000]) {
        while (select.length < n) {
          const id = String(select.length+1).padStart(4,'0')
          select.add(new Option('Member '+id,'m'+id))
        }
        const [owner] = agent.snapshot()
        results.push({n,bytes:new TextEncoder().encode(JSON.stringify(owner)).length,exposed:owner.items.length})
      }
      const match = agent.query ? await agent.query({within:'Owner',text:'0987'}) : null
      let status = 'Idle'
      button.onclick = () => {
        status = 'Saving'
        const request = new Promise(resolve => setTimeout(() => {
          status = 'Rejected'
          resolve({error:'Name already in use'})
        },100))
        agent.waitUntil?.(request)
      }
      const result = await agent.act({steps:[{ref:'Save',action:'press'}]})
      const onReturn = status
      await new Promise(resolve => setTimeout(resolve,120))
      return {results,match,result,onReturn,eventual:status}
    })
    console.log(JSON.stringify(report,null,2))
    if (!process.argv[2]) {
      assert.equal(report.match[0].items[0].value,'m0987')
      assert.equal(report.result.ok,false)
      assert.equal(report.onReturn,'Rejected')
      assert(report.results[2].bytes < 1500)
    }
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e); process.exitCode=1})
