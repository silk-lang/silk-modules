// Synchronous Node adapter for the Silk VCS1 compiler. The guest borrows two
// disjoint linear memory ranges. No guest pointers escape a compilation.
import { readFileSync, existsSync } from 'node:fs'

const MAX = 64 * 1024 * 1024
const PAGE = 65536
const kinds = ['at-rule', 'selector', 'property', 'value', 'feature', 'animation']
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const math = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, sin: Math.sin, cos: Math.cos,
  atan2: Math.atan2, pow: Math.pow, floor: Math.floor, ceil: Math.ceil,
  trunc: Math.trunc, round: Math.round, exp: Math.exp, log: Math.log, tan: Math.tan,
}

function defaultPath() {
  if (process.env.SILK_CSS_WASM) return process.env.SILK_CSS_WASM
  const adjacent = new URL('./css.wasm', import.meta.url)
  if (existsSync(adjacent)) return adjacent
  return new URL('../../../build/wasm/direct/css.wasm', import.meta.url)
}

function fail(message, diagnostics) {
  const err = new Error(message)
  err.diagnostics = diagnostics
  throw err
}

// Decode CSS string escapes, including up to six hexadecimal digits and
// their optional whitespace separator, before invoking a URL resolver.
function unquote(token) {
  if (token.startsWith('"') || token.startsWith("'")) token = token.slice(1, -1)
  return token.replace(/\\(?:([0-9a-f]{1,6})(?:\r\n|[\t\n\f\r ])?|(\r\n|[\n\f\r])|(.))/giu,
    (_, hex, newline, char) => {
      if (newline) return ''
      if (!hex) return char
      const code = Number.parseInt(hex, 16)
      return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)
        ? '\ufffd' : String.fromCodePoint(code)
    })
}

function quoted(url) {
  const escaped = url.replace(/[\x00-\x1f\x7f"\\]/gu, c => {
    if (c === '"') return '\\"'
    if (c === '\\') return '\\\\'
    return '\\' + c.codePointAt(0).toString(16) + ' '
  })
  return encoder.encode('"' + escaped + '"')
}

function resolveSources(bytes, urls, resolveUrl, changes) {
  let total = 0
  for (const [node, { offset, length, tokens }] of urls) {
    const value = bytes.subarray(offset, offset + length)
    const parts = []
    let previous = 0
    for (const [start, end] of tokens) {
      const original = unquote(decoder.decode(value.subarray(start, end)))
      const resolved = resolveUrl(original)
      if (typeof resolved !== 'string') throw new TypeError('resolveUrl must return a string')
      if (resolved === original) continue
      if (resolved.length > MAX) throw new RangeError('Resolved font URLs exceed the 64 MiB limit')
      const replacement = quoted(resolved)
      total += replacement.length
      if (total > MAX) throw new RangeError('Resolved font URLs exceed the 64 MiB limit')
      parts.push(value.subarray(previous, start), replacement)
      previous = end
    }
    if (parts.length) {
      parts.push(value.subarray(previous))
      changes.set(node, Buffer.concat(parts))
    }
  }
}

/** Create an isolated compiler from a .wasm URL or path, bytes or compiled module. */
export function createCompiler(source = defaultPath()) {
  const module = source instanceof WebAssembly.Module ? source : new WebAssembly.Module(
    typeof source === 'string' || source instanceof URL ? readFileSync(source) : source)
  let current
  function text(start, length) {
    return decoder.decode(new Uint8Array(memory.buffer, start, length))
  }
  const guest = new WebAssembly.Instance(module, {
    env: {
      ...math,
      diagnostic(kind, address, length, prefix, prefixLength, scope) {
        const name = text(address, length)
        const feature = prefixLength ? text(prefix, prefixLength) + (kind === 5 ? ': ' : '') + name : name
        const destination = kind === 5 ? current.animations : current.dropped
        const key = kind + '/' + scope + '/' + feature
        const entry = destination.get(key)
        if (!entry) destination.set(key, { kind: kinds[kind], feature, count: 1 })
        else if (kind !== 5) entry.count++
      },
      omit(node) {
        current.changes.set(node, null)
      },
      font_url(node, offset, length, start, end) {
        if (!current.urls.has(node)) current.urls.set(node, { offset, length, tokens: [] })
        current.urls.get(node).tokens.push([start, end])
      },
    },
  }).exports
  const memory = guest.memory
  const base = memory.buffer.byteLength

  function reserve(end) {
    if (end > 0x7fffffff) throw new RangeError('Compiled stylesheet exceeds the guest memory limit')
    const extra = end - memory.buffer.byteLength
    if (extra > 0) memory.grow(Math.ceil(extra / PAGE))
  }

  // The host sends only sorted edits. Silk rebuilds record sizes, counts
  // and nested ranges and rejects edits pointing into a removed subtree.
  function rewrite(start, length, changes, diagnostics) {
    let patchSize = 0
    for (const value of changes.values()) patchSize += 8 + (value?.length ?? 0)
    const patch = start + length
    const output = patch + patchSize
    const capacity = length + patchSize
    reserve(output + capacity)
    const view = new DataView(memory.buffer, patch, patchSize)
    const data = new Uint8Array(memory.buffer, patch, patchSize)
    let pos = 0
    for (const offset of [...changes.keys()].sort((a, b) => a - b)) {
      const value = changes.get(offset)
      view.setUint32(pos, offset, true)
      view.setUint32(pos + 4, value?.length ?? 0, true)
      pos += 8
      if (value) {
        data.set(value, pos)
        pos += value.length
      }
    }
    const size = guest.rewrite_stylesheet(start, length, patch, patchSize, output, capacity)
    if (!size) fail('Stylesheet rewrite failed', diagnostics)
    return new Uint8Array(memory.buffer, output, size).slice()
  }

  return function compile(css, { strict = false, resolveUrl } = {}) {
    if (current) throw new Error('Stylesheet compilation cannot run inside resolveUrl')
    if (resolveUrl !== undefined && typeof resolveUrl !== 'function') throw new TypeError('resolveUrl must be a function')
    const input = encoder.encode(css)
    if (input.length > MAX) throw new RangeError('Stylesheet exceeds the 64 MiB compiler input limit')
    const output = base + input.length
    let capacity = 64 + input.length * 2
    reserve(output + capacity)
    new Uint8Array(memory.buffer, base, input.length).set(input)
    current = { changes: new Map(), urls: new Map(), dropped: new Map(), animations: new Map() }
    try {
      let size = guest.compile_stylesheet(base, input.length, output, capacity, resolveUrl ? 1 : 0)
      if (!size) {
        // Dense input can consist almost entirely of very short records.
        // Each record needs a 9-byte header in addition to its payload.
        capacity = 64 + input.length * 4
        reserve(output + capacity)
        size = guest.compile_stylesheet(base, input.length, output, capacity, resolveUrl ? 1 : 0)
      }
      const diagnostics = [...current.dropped.values()]
      if (!size) fail('Stylesheet compilation failed', diagnostics)
      if (strict && diagnostics.length) fail('Stylesheet contains unsupported CSS in strict mode', diagnostics)
      for (const warning of current.animations.values()) diagnostics.push(warning)
      const bytes = new Uint8Array(memory.buffer, output, size)
      if (resolveUrl) resolveSources(bytes, current.urls, resolveUrl, current.changes)
      return {
        bytes: current.changes.size ? rewrite(output, size, current.changes, diagnostics) : bytes.slice(),
        diagnostics,
      }
    } finally {
      current = undefined
    }
  }
}

let compile

/** Compile CSS into owned VCS1 bytes and aggregated UI feature diagnostics. */
export function compileStylesheet(css, options) {
  compile ??= createCompiler()
  return compile(css, options)
}
