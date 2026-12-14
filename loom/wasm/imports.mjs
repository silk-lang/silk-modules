// The freestanding compilers place extern functions under "env". The
// original page/worker loads browser imports from "dom". Change only the
// three-byte module name, preserving every section and offset.
import { readFileSync, writeFileSync } from 'node:fs'
const path = process.argv[2]
const data = readFileSync(path)
const imports = WebAssembly.Module.imports(new WebAssembly.Module(data))
let cursor = 8
function uint() {
  let n = 0
  for (let shift = 0; shift < 35; shift += 7) {
    const byte = data[cursor++]
    n |= (byte & 127) << shift
    if (!(byte & 128)) return n >>> 0
  }
  throw new Error('invalid Wasm varuint32')
}
while (cursor < data.length) {
  const section = data[cursor++]
  const size = uint()
  const end = cursor + size
  if (section === 2) {
    if (uint() !== imports.length) throw new Error('unexpected import count')
    for (const entry of imports) {
      if (entry.module !== 'env' || entry.kind !== 'function' ||
        !['apply', 'measure', 'navigate'].includes(entry.name) || uint() !== 3) {
        throw new Error('unexpected import ' + JSON.stringify(entry))
      }
      data.write('dom', cursor, 3)
      cursor += 3
      const length = uint()
      cursor += length
      if (data[cursor++] !== 0) throw new Error('expected function')
      uint()
    }
    if (cursor !== end) throw new Error('unexpected Wasm import')
  }
  cursor = end
}
new WebAssembly.Module(data)
writeFileSync(path, data)
