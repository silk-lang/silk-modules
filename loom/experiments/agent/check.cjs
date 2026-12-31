// Exercise the interactive comparison and guards in real Chromium.
const {chromium} = require('playwright')
const {open} = require('./trial.cjs')
const {resolve} = require('node:path')
const assert = require('node:assert/strict')

async function check(browser) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', r => r.fulfill({
    path: resolve(__dirname,'../../../build/loom-agent/lab.html'), contentType:'text/html'
  }))
  await page.goto('http://localhost/lab')
  const run = async index => {
    await page.locator('nav button').nth(index).click()
    await page.waitForSelector('nav button:enabled')
    return page.evaluate(() => Array.from(document.querySelectorAll('iframe'), frame => frame.contentWindow.saved))
  }
  await page.waitForSelector('nav button:enabled')
  assert.equal(await page.getByText(/8 controls/).count(), 2)
  const initial = {name:'Atlas', visibility:'team', notifications:false, weekly:true, ada:'viewer', jules:'viewer'}
  assert.deepEqual(await run(1), [initial,initial])
  assert.deepEqual(await run(2), [initial,initial])
  assert.equal(await page.getByText(/Stopped at step 2/).count(),2)
  const recovered = {...initial,name:'Delta',jules:'editor'}
  assert.deepEqual(await run(3), [recovered,recovered])
  assert.deepEqual(await run(4), [recovered,recovered])
  assert.equal(await page.getByText(/Stopped at step 1/).count(),2)
  await page.setViewportSize({width:350,height:720})
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  await page.close()

  const loom = await open(browser, 'loom-team')
  await loom.getByRole('textbox',{name:'Project name'}).fill('Crépuscule')
  await loom.getByRole('switch').press('Space')
  await loom.getByRole('button',{name:'Save changes'}).click()
  assert.deepEqual(await loom.evaluate(() => window.saved),
    {...initial, name:'Crépuscule', visibility:'private', weekly:false})
  const guards = await loom.evaluate(async () => {
    const toggle = document.querySelector('[role=switch]')
    const name = document.querySelector('#name input')
    const step = {ref:agent.snapshot().find(x => x.component === 'switch').ref, action:'setChecked',args:[true]}
    name.dataset.agentSecret = ''
    const redacted = !JSON.stringify(agent.snapshot()).includes('Crépuscule')
    toggle.dataset.agentConfirm = 'Change notifications'
    const denied = await agent.act({steps:[step]})
    delete toggle.dataset.agentConfirm
    toggle.replaceWith(toggle.cloneNode(true))
    const stale = await agent.act({steps:[step]})
    return [redacted,denied.ok,stale.ok,document.querySelector('[role=switch]').checked]
  })
  assert.deepEqual(guards, [true,false,false,false])
  await loom.close()
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
  try { await check(browser) } finally { await browser.close() }
  console.log('Both apps saved and recovered. Keyboard, stale ref, secret and confirmation checks passed.')
}
main().catch(e => {console.error(e); process.exitCode = 1})
