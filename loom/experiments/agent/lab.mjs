import {embed} from './embed.mjs'
// Make a single offline page with two independent, live browsing contexts.
import {readFileSync, writeFileSync} from 'node:fs'
const out = '../../../build/loom-agent/'
const read = path => readFileSync(path, 'utf8')
const sdk = read('sdk/sdk.html').replace('<body class="sdk">', '<body class="sdk" data-team>')
const loom = read(out + 'team.html')
writeFileSync(out + 'lab.html', read('lab.html')
  .replace('LOOM_PAGE', () => embed(loom)).replace('SDK_PAGE', () => embed(sdk)))
