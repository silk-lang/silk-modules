import {embed} from './embed.mjs'
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

const dir = fileURLToPath(new URL('.', import.meta.url))
const cwd = resolve(dir, '../../..')
const out = resolve(cwd, 'build/loom-agent')
mkdirSync(out, {recursive: true})
const read = path => readFileSync(resolve(dir, path), 'utf8')
for (const name of ['settings','team','queue']) {
  const team = name === 'team'
  const queue = name === 'queue'
  const style = read('style.css') + (queue ? read('owner.css') + read('queue.css') : '')
  const sources = queue ? ['owner.js','order.js','queue.js'] : ['host.js']
  const script = ['../../agent.mjs', ...sources].map(read).join('\n')
  const bin = resolve(out, name)
  execFileSync('tools/silk', ['--root', '.', ...(team ? ['--cfg', 'team'] : []),
    queue ? 'loom/experiments/agent/queue.silk' : 'loom/experiments/agent/settings.silk', '-o', bin], {cwd, stdio: 'inherit'})
  const html = execFileSync(bin, [], {encoding: 'utf8'})
  writeFileSync(bin + '.html', html.replace('</head>', () => '<style>' + style + '</style></head>')
    .replace('</body>', () => '<script type="module">' + script + '</script></body>'))
}

writeFileSync(resolve(out,'guide.html'), read('guide.html')
  .replace('LOOM_PAGE', () => embed(readFileSync(resolve(out,'queue.html'), 'utf8'))))
