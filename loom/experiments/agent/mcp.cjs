// A private application adapter for the repo's unmodified ui-inspect-mcp.
// Only the three extension commands are implemented by this HTML fixture.
const {chromium} = require('playwright')
const {open, call} = require('./trial.cjs')
const {createServer} = require('node:net')
const {mkdtempSync, rmdirSync} = require('node:fs')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {resolve} = require('node:path')
const {tmpdir} = require('node:os')
const {createInterface} = require('node:readline')

async function main() {
  const {agentExtension, agentReply} = await import('../../agent_tools.mjs')
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
  const dir = mkdtempSync(resolve(tmpdir(), 'loom-agent-'))
  const address = resolve(dir, 'app.sock')
  const server = createServer()
  try {
    const page = await open(browser, process.argv[2] || 'loom-team')
    const agent = {
      snapshot: () => call(page, 'snapshot'),
      query: query => call(page, {query}),
      act: input => call(page, input)
    }
    const handle = request => request.cmd === 'hello'
      ? {ok:true, extensions:[agentExtension]} : agentReply(agent, request)
    server.on('connection', socket => {
      socket.on('error', () => socket.destroy())
      createInterface({input: socket}).once('line', async line => {
        try { socket.end(JSON.stringify(await handle(JSON.parse(line))) + '\n') }
        catch (e) { socket.end(JSON.stringify({ok:false, error:e.message}) + '\n') }
      })
    })
    server.listen(address)
    await once(server, 'listening')
    const exe = resolve(__dirname, '../../../.silk-cache/out/ui-inspect-mcp')
    const child = spawn(exe, ['--connect', address], {stdio: 'inherit'})
    const [code] = await once(child, 'exit')
    process.exitCode = code ?? 1
  } finally {
    server.close()
    await browser.close()
    rmdirSync(dir)
  }
}
main().catch(e => {console.error(e); process.exitCode = 1})
