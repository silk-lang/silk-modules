const {chromium} = require('playwright')
const {open,call} = require('./trial.cjs')
const assert = require('node:assert/strict')

const select = id => ({ref:'Owner',action:'setValue',args:[id]})
const search = text => ({ref:'Owner',action:'setQuery',args:[text]})
const rename = name => ({ref:'Release name',action:'setValue',args:[name]})
const save = {ref:'Save release',action:'press'}
const archive = {ref:'Archive release',action:'press'}
const find = (page,text) => call(page,{query:{within:'Owner',text}})

async function compare(browser, impl) {
  const page = await open(browser, impl + '-queue')
  const report = {}
  const run = (...steps) => call(page,{steps})
  const cold = await find(page,'Member 0987')
  report.cold = cold[0].items
  report.runs = []
  for (let i = 981; i <= 988; i++) {
    const text = '0'+i
    const id = 'm'+text
    // SDK filters its loaded items by changing the visible search term.
    // The Loom example can query its backing store without opening a popup.
    let reply
    if (impl === 'sdk') reply = await run(search(text),select(id))
    else {
      const query = await find(page,text)
      assert.deepEqual(query[0].items,[{value:id,label:'Member '+text}])
      reply = await run(select(query[0].items[0].value))
    }
    const state = await call(page,'snapshot')
    report.runs.push({target:id, ok:reply.ok, value:state.find(c=>c.label==='Owner').value,
      failedStep:reply.error?.step})
  }
  // Start the validation case with no prior search in flight.
  await page.reload()
  await page.waitForFunction(() => window.agent && document.querySelector('output'))
  if (impl === 'sdk') {
    await run({ref:'Owner',action:'setOpen',args:[true]},search('Member 0987'))
  }
  let found
  for (let i=0; i<30; i++) {
    found = await find(page,'Member 0987')
    if (found[0]?.items?.[0]?.value === 'm0987') break
    await page.waitForTimeout(25)
  }
  assert.equal(found[0].items[0].value,'m0987')
  const rejected = await run(select('m0987'),rename('Taken'),save,archive)
  assert.equal(rejected.error?.step,2)
  assert.match(rejected.error.message,/Name already in use/)
  assert.equal(await call(page,'saved'),null)
  report.validation = rejected.error.message
  const retry = await run(rename('Nova'),save,archive)
  assert.equal(retry.error?.step,2)
  assert.match(retry.error.message,/person|confirm/i)
  if (impl === 'loom') {
    assert.equal(retry.steps[1].receipt,'Release saved')
    report.receipt = retry.steps[1].receipt
  }
  report.confirmation = retry.error.message
  report.saved = await call(page,'saved')
  assert.equal(report.saved.owner,'m0987')
  assert.equal(report.saved.name,'Nova')
  assert.equal(await call(page,'archived'),false)
  await page.close()
  return report
}

async function human(browser) {
  const page = await open(browser,'loom-queue')
  page.setDefaultTimeout(3500)
  const input = page.getByRole('combobox')
  const rows = page.getByRole('option')
  assert(await rows.count() <= 7)
  await input.fill('0123')
  await page.getByRole('option',{name:'Member 0123'}).waitFor()
  const [result] = await find(page,'Member 0987')
  assert.equal(result.items[0].value,'m0987')
  assert.equal(await input.inputValue(),'0123')
  await input.press('Enter')
  await page.locator('li').last().dragTo(page.locator('li').first())
  await page.getByRole('button',{name:'Save release'}).click()
  await page.getByText('Saved',{exact:true}).waitFor()
  assert.deepEqual(await call(page,'saved'),{name:'Orbit',owner:'m0123',stages:['Production','Canary','Preview']})
  await page.getByRole('button',{name:'Move Production down'}).press('Enter')
  const order = (await call(page,'snapshot')).find(c=>c.component==='reorder')
  assert.deepEqual(order.value,['Canary','Production','Preview'])
  const moved = await call(page,{steps:[{ref:order.ref,action:'moveTo',args:['Production',0]},save]})
  assert.equal(moved.ok,true)
  assert.equal((await call(page,'saved')).stages[0],'Production')
  await page.close()
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const loom = await compare(browser,'loom')
    const sdk = await compare(browser,'sdk')
    await human(browser)
    console.log(JSON.stringify({loom,sdk},null,2))
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e); process.exitCode=1})
