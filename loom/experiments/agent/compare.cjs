// Reproducible bridge probes. Keep the error cases independent of each other.
const {chromium} = require('playwright')
const {open, call} = require('./trial.cjs')
const assert = require('node:assert/strict')
const {gzipSync} = require('node:zlib')
const {readFileSync} = require('node:fs')
const {resolve} = require('node:path')
const bytes = obj => Buffer.byteLength(JSON.stringify(obj))
const set = (ref, value) => ({ref, action: typeof value === 'boolean' ? 'setChecked' : 'setValue', args: [value]})
const save = {ref: 'Save changes', action: 'press'}

async function run(browser, impl) {
  const report = {}
  for (const mode of ['settings','team']) {
    const page = await open(browser, impl + '-' + mode)
    const snapshot = await call(page, 'snapshot')
    const option = (label, value) => snapshot.find(x => x.label === label).items.find(x => x.label === value).value
    const role = name => snapshot.find(x => x.section === name).ref
    const team = mode === 'team'
    const steps = team
      ? [set(role('Jules Park'), option('Role','Editor')), set(role('Ada Chen'), option('Role','Admin')), save]
      : [set('Project name','Atlas'), set('Visibility',option('Visibility','Team')),
        set('Notifications',false), set('Weekly report',true), save]
    const result = await call(page, {steps})
    assert.equal(result.ok, true)
    const saved = await call(page, 'saved')
    assert.deepEqual(saved, team
      ? {name:'Apollo',visibility:'private',notifications:true,weekly:false,ada:'admin',jules:'editor'}
      : {name:'Atlas',visibility:'team',notifications:false,weekly:true})
    const html = readFileSync(resolve(__dirname, impl === 'sdk' ? 'sdk/sdk.html' : '../../../build/loom-agent/'+mode+'.html'))
    report[mode] = {bytes:html.length, gzip:gzipSync(html).length, snapshot:bytes(snapshot), reply:bytes(result), saved}
    if (team) {
      const cases = {
        ambiguous: set('Role',option('Role','Admin')),
        qualified: set('Jules Park > Role',option('Role','Editor')),
        wrongOption: set('Visibility','Everyone'),
        disabled: set('Billing',true),
        wrongType: {ref:'Notifications', action:'setChecked', args:['false']},
        missing: set('c999',true),
        badShape: {ref:'Weekly report', action:'setChecked', value:true},
      }
      report.probes = {}
      for (const [key,attempt] of Object.entries(cases)) {
        await page.reload()
        await page.waitForFunction(() => window.agent && document.querySelector('output'))
        await call(page, 'snapshot')
        const response = await call(page, {steps:[set('Project name','Partial'),attempt,save]})
        const after = await call(page, 'snapshot')
        report.probes[key] = {ok:response.ok, error:response.error, firstRan:after[0].value === 'Partial',
          saved:await call(page,'saved')}
      }
    }
    await page.close()
  }
  return report
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const results = {}
    for (const name of ['loom','sdk']) results[name] = await run(browser, name)
    console.log(JSON.stringify(results, null, 2))
  } finally { await browser.close() }
}
main().catch(e => {console.error(e); process.exitCode = 1})
