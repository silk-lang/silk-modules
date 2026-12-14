// JavaScript wrapper for svg-wasm. No dependencies; works in browsers and Node.

import { instantiate } from '../../fonts/wasm/runtime.mjs'

const PIXELS = 0
const SIZE = 1
const ERRORS = ['', 'invalid document', 'invalid font', 'too large', 'out of memory']

export class SvgRenderError extends Error {
  constructor(status) {
    super(`svg_render failed: ${ERRORS[status] ?? `status ${status}`}`)
    this.status = status
  }
}

export class SvgRenderer {
  /** `source` is the module's bytes, a Response, or a URL to fetch. */
  static async instantiate(source) {
    const renderer = new SvgRenderer()
    renderer.#call = await instantiate(source)
    return renderer
  }

  #call

  /**
   * Renders `svg` (a string or bytes). `fonts` lists font files as bytes; the first face is
   * the initial font. Options: `width` and `height` in output pixels (0 sizes from the
   * document), `viewportWidth` and `viewportHeight` in CSS pixels (default 300 by 150).
   * An optional finite time in seconds samples animation before sizing.
   * Returns `{ width, height, pixels }` with premultiplied sRGB RGBA8 pixels.
   */
  render(svg, fonts, options = {}) {
    const document = typeof svg === 'string' ? new TextEncoder().encode(svg) : svg
    let total = 0
    for (const font of fonts) total += 4 + font.length
    const packed = new Uint8Array(total)
    const view = new DataView(packed.buffer)
    let at = 0
    for (const font of fonts) {
      view.setUint32(at, font.length, true)
      packed.set(font, at + 4)
      at += 4 + font.length
    }
    const args = [
      document.length, packed.length, options.width ?? 0, options.height ?? 0,
      options.viewportWidth ?? 0, options.viewportHeight ?? 0,
    ]
    const timed = options.time !== undefined
    if (timed) {
      if (!Number.isFinite(options.time)) throw new TypeError('Expected a finite SVG time in seconds')
      args.push(options.time)
    }
    const { status, outputs } = this.#call(timed ? 'svg_render_at' : 'svg_render', [document, packed], args)
    if (status !== 0) throw new SvgRenderError(status)
    const data = Object.fromEntries(outputs)
    const size = new DataView(data[SIZE].buffer)
    return { width: size.getUint32(0, true), height: size.getUint32(4, true), pixels: data[PIXELS] }
  }
}

/** Straight-alpha RGBA, as `ImageData` takes, from premultiplied pixels. */
export function unpremultiply(pixels) {
  const out = new Uint8ClampedArray(pixels.length)
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3]
    out[i + 3] = a
    if (a === 0) continue
    // As the renderer's PNG encoder: round half up, capped at 255.
    for (let c = i; c < i + 3; c++) out[c] = pixels[c] >= a ? 255 : Math.floor((pixels[c] * 255 + (a >> 1)) / a)
  }
  return out
}
