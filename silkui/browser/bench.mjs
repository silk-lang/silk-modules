// Exclude startup and browser GPU latency. The guest builds all four
// fixtures and returns packed streams and a CPU reference for each.
import { readFile } from 'node:fs/promises'
import { instantiate } from '../../fonts/wasm/runtime.mjs'
import { deepStrictEqual } from 'node:assert'

async function subject(path) {
  return { path, guest: await instantiate(readFile(path)), times: [], wall: [] }
}
const subjects = await Promise.all(process.argv.slice(2).map(subject))
if (!subjects.length) throw new Error('Provide at least one tree Wasm guest')
const references = []
for (let sample = 0; sample < 13; sample++) {
  for (const item of subjects) {
    const start = performance.now()
    const usage = process.threadCpuUsage()
    item.atlasBytes = 0
    for (let i = 0; i < 4; i++) {
      const { status, outputs } = item.guest('sample_start', [], [i])
      const cpu = outputs.find(([k])=>k===2)?.[1]
      if (!status || !cpu) throw new Error('incomplete sample')
      if (!sample) {
        references[i] ??= cpu
        deepStrictEqual(cpu, references[i], 'CPU image changed for scene '+i)
      }
      for (const [k,v] of outputs) if (k===8) item.atlasBytes += v.byteLength
      item.guest('sample_drop', [], [status])
    }
    const elapsed = process.threadCpuUsage(usage)
    if (sample >= 2) {
      item.times.push((elapsed.user + elapsed.system)/1000)
      item.wall.push(performance.now()-start)
    }
  }
  subjects.reverse()
}
const median = a => a.sort((a,b)=>a-b)[5].toFixed(2)
for (const item of subjects)
  console.log(item.path, 'texture bytes', item.atlasBytes, 'median thread ms', median(item.times), 'median wall ms', median(item.wall))
