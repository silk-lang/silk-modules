// Feed JSON lines to a fresh page. Stdout is the raw bridge reply. Each trace
// also captures the application's committed state independently of that reply.
const {chromium} = require('playwright')
const {createInterface} = require('node:readline')
const {resolve} = require('node:path')
const {appendFileSync} = require('node:fs')

async function open(browser, variant) {
  if (!/^(loom|sdk)-(settings|team|queue)$/.test(variant)) throw Error('Expected (loom|sdk)-(settings|team|queue)')
  const [impl, mode] = variant.split('-')
  const html = resolve(__dirname, impl === 'sdk' ? (mode === 'queue' ? 'sdk/queue.html' : 'sdk/sdk.html') : '../../../build/loom-agent/' + mode + '.html')
  const page = await browser.newPage()
  page.on('pageerror', err => console.error(err))
  await page.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({path: html, contentType: 'text/html'}) : route.abort())
  await page.goto('http://localhost/experiment' + (mode === 'team' ? '?team=1' : ''))
  await page.waitForFunction(() => window.agent && document.querySelector('output'))
  return page
}

async function call(page, request) {
  if (request === 'snapshot') return page.evaluate(() => window.agent.snapshot())
  if (request === 'saved') return page.evaluate(() => window.saved)
  if (request === 'archived') return page.evaluate(() => window.archived)
  if (request?.query) return page.evaluate(input => window.agent.query(input), request.query)
  return page.evaluate(input => window.agent.act(input), request)
}

async function main() {
  const [, , variant, trace] = process.argv
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const page = await open(browser, variant)
    const consume = async line => {
      if (line.trim() === 'quit') return false
      try {
        const input = line.startsWith('{') ? JSON.parse(line) : line.trim()
        const result = await call(page, input)
        const saved = await call(page, 'saved')
        if (trace) appendFileSync(trace, JSON.stringify({variant, input, result, saved}) + '\n')
        console.log(JSON.stringify(result))
      } catch (e) { console.log(JSON.stringify({error: e.message})) }
      return true
    }
    const lines = createInterface({input: process.stdin})
    for await (const line of lines) if (!await consume(line)) break
  } finally { await browser.close() }
}

module.exports = {open, call}
if (require.main === module) main().catch(e => {console.error(e); process.exitCode = 1})
