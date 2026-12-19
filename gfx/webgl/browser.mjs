import { createGL } from './host.mjs'

function browserMath() {
  const extremum = operation => (left, right) => {
    if (Number.isNaN(left)) return right
    if (Number.isNaN(right)) return left
    return operation(left, right)
  }
  const math = {
    fabs: Math.abs,
    exp2: value => 2 ** value,
    round: value => Math.sign(value) * Math.round(Math.abs(value)),
    fma: (left, right, add) => left * right + add,
    fmod: (value, divisor) => value % divisor,
    fmin: extremum(Math.min),
    fmax: extremum(Math.max),
  }
  for (const name of Object.getOwnPropertyNames(Math)) {
    if (typeof Math[name] === 'function' && !(name in math)) math[name] = Math[name]
  }
  for (const [name, fn] of Object.entries(math)) math[name + 'f'] = fn
  return math
}

function elapsedHours(timestamp) {
  return Math.max(0, Date.now() - timestamp) / 3600000
}

function browserStorage(key, text) {
  let fields = [], numbers = 0
  function configure(address, length, count) {
    fields = text(address, length).split(' ')
    numbers = count
  }

  function save(...values) {
    if (!key || !fields.length) return
    const data = { t: Date.now() }
    fields.forEach((field, index) => {
      data[field] = index < numbers ? values[index] : Boolean(values[index])
    })
    try { localStorage.setItem(key, JSON.stringify(data)) } catch {}
  }

  function restore(app) {
    if (!key || !fields.length) return
    let data
    try { data = JSON.parse(localStorage.getItem(key)) } catch { return }
    if (!Number.isFinite(data?.t)) return
    const values = fields.map(field => data[field])
    if (!values.slice(0, numbers).every(Number.isFinite)) return
    if (!values.slice(numbers).every(value => typeof value === 'boolean')) return
    app.restore(...values, elapsedHours(data.t))
  }
  return { configure, save, restore }
}

function clickAudio() {
  let context, master, noise
  function resume() {
    if (context?.state === 'suspended') context.resume().catch(() => {})
  }
  function suspend() {
    if (context?.state === 'running') context.suspend().catch(() => {})
  }
  function unlock() {
    if (context) return resume()
    const Audio = window.AudioContext ?? window.webkitAudioContext
    if (!Audio) return
    try { context = new Audio({ latencyHint: 'interactive' }) } catch { return }
    const compressor = context.createDynamicsCompressor()
    compressor.threshold.value = -14
    compressor.ratio.value = 4
    compressor.attack.value = 0.002
    compressor.release.value = 0.12
    master = context.createGain()
    master.gain.value = 0.8
    master.connect(compressor).connect(context.destination)

    noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.05), context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1
    resume()
  }

  function envelope(time, peak, attack, decay) {
    const node = context.createGain()
    node.gain.setValueAtTime(0, time)
    node.gain.linearRampToValueAtTime(peak, time + attack)
    node.gain.exponentialRampToValueAtTime(0.001, time + decay)
    node.connect(master)
    return node
  }

  function click(frequency, level, decay, start, end, gain, duration) {
    if (context?.state !== 'running') return
    const time = context.currentTime + 0.002
    const source = context.createBufferSource()
    source.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 2.5
    source.connect(filter).connect(envelope(time, level, 0.0012, decay))
    source.start(time, Math.random() * 0.02, 0.03)

    const tone = context.createOscillator()
    tone.type = 'sine'
    tone.frequency.setValueAtTime(start, time)
    tone.frequency.exponentialRampToValueAtTime(end, time + 0.03)
    tone.connect(envelope(time, level * gain, 0.002, duration))
    tone.start(time)
    tone.stop(time + 0.06)
  }
  return { unlock, click, resume, suspend }
}

function browserInput(canvas, app, unlock) {
  const captured = new Set()
  const seconds = () => performance.now() / 1000
  function pointer(event, phase) {
    const { pointerId, pointerType, clientX, clientY } = event
    const rect = canvas.getBoundingClientRect()
    app.pointer(phase, pointerId, clientX - rect.left, clientY - rect.top, pointerType === 'mouse', seconds())
  }
  canvas.addEventListener('pointerdown', event => {
    event.preventDefault()
    unlock()
    canvas.setPointerCapture(event.pointerId)
    captured.add(event.pointerId)
    pointer(event, 0)
  })
  canvas.addEventListener('pointermove', event => pointer(event, 1))
  canvas.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') pointer(event, 4)
  })
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => {
      const id = event.pointerId
      if (!captured.delete(id)) return
      pointer(event, name === 'pointerup' ? 2 : 3)
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    })
  }
  window.addEventListener('blur', () => {
    for (const id of captured) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    }
    captured.clear()
    app.pointer(5, 0, 0, 0, 0, seconds())
  })

  function key(event) {
    if (!/^(Key[A-Z]|Digit[0-9])$/.test(event.code)) return
    const down = event.type === 'keydown'
    if (down && (event.metaKey || event.ctrlKey || event.altKey || event.repeat)) return
    if (down) unlock()
    app.key(event.code.charCodeAt(event.code.length - 1), down)
  }
  window.addEventListener('keydown', key)
  window.addEventListener('keyup', key)
  window.addEventListener('touchend', unlock, { passive: true })
  window.addEventListener('click', unlock)
  for (const name of ['contextmenu', 'gesturestart', 'gesturechange', 'dblclick', 'selectstart']) {
    canvas.addEventListener(name, event => event.preventDefault(), { passive: false })
  }
}

function browserViewport(canvas) {
  let scale = 1, pending = true, density = 0
  const schedule = () => { pending = true }
  window.addEventListener('resize', schedule)
  window.addEventListener('orientationchange', schedule)
  window.visualViewport?.addEventListener('resize', schedule)
  new ResizeObserver(schedule).observe(canvas)

  function update(app) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * scale
    if (!pending && density === ratio) return
    pending = false
    density = ratio
    const width = Math.max(1, canvas.clientWidth)
    const height = Math.max(1, canvas.clientHeight)
    const pixelsWide = Math.max(1, Math.floor(width * ratio))
    const pixelsHigh = Math.max(1, Math.floor(height * ratio))
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh
    const style = getComputedStyle(document.documentElement)
    const insets = ['--sal', '--sat', '--sar', '--sab'].map(name => parseFloat(style.getPropertyValue(name)) || 0)
    app.resize(width, height, ...insets, pixelsWide, pixelsHigh)
  }
  return { update, scale(value) { scale = value; schedule() } }
}

function browserFrames(canvas, app, audio, viewport) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let hiddenAt = null, lost = false, first = true
  let last = performance.now(), request
  function frame(now) {
    viewport.update(app)
    app.frame(Math.max(0, Math.min(0.1, (now - last) / 1000)), !reduced.matches)
    last = now
    if (first) {
      first = false
      canvas.classList.add('ready')
    }
    request = requestAnimationFrame(frame)
  }

  function hide() {
    if (hiddenAt !== null) return
    if (request !== undefined) cancelAnimationFrame(request)
    hiddenAt = Date.now()
    app.save()
    audio.suspend()
  }
  function show() {
    if (hiddenAt === null || lost || document.hidden) return
    app.resume(elapsedHours(hiddenAt))
    hiddenAt = null
    audio.resume()
    last = performance.now()
    request = requestAnimationFrame(frame)
  }
  document.addEventListener('visibilitychange', () => document.hidden ? hide() : show())
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    lost = true
    hide()
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  if (document.hidden) hide()
  else request = requestAnimationFrame(frame)
}

export async function run(canvas, wasmBytes, modelBytes, shaders, storageKey) {
  let app
  const memory = () => app.memory
  const decoder = new TextDecoder()
  const text = (address, length) => decoder.decode(new Uint8Array(memory().buffer, address, length))
  const storage = browserStorage(storageKey, text)
  const audio = clickAudio()
  const viewport = browserViewport(canvas)
  const math = browserMath()
  const env = {
    ...math,
    ...createGL(canvas, memory, shaders),
    browser_log: (address, length) => console.log(text(address, length)),
    browser_scale: viewport.scale,
    browser_storage: storage.configure,
    browser_save: storage.save,
    browser_click: audio.click,
    browser_vibrate(milliseconds) {
      if (navigator.userActivation?.isActive) navigator.vibrate?.(milliseconds)
    },
  }
  const { instance } = await WebAssembly.instantiate(wasmBytes, { env, math })
  app = instance.exports
  const buffer = app.modelBuffer(modelBytes.byteLength)
  if (!buffer) throw new Error('Unable to allocate model buffer')
  new Uint8Array(memory().buffer, buffer, modelBytes.byteLength).set(modelBytes)
  const seed = Math.floor(Math.random() * 4294967296)
  if (app.init(seed) !== 1) throw new Error('Unable to initialize WebGL application')
  storage.restore(app)
  browserInput(canvas, app, audio.unlock)
  browserFrames(canvas, app, audio, viewport)
}
