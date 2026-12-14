// JavaScript inputs from ui-js-tests globals, clipboardItems, decodedImages and formData.
globalThis.order = []; setTimeout(() => order.push('b'), 20); setTimeout((x) => order.push(x), 10, 'a'); const every = setInterval(() => { order.push('i'); if (order.filter((x) => x === 'i').length === 2) clearInterval(every) }, 15); clearTimeout(setTimeout(() => order.push('never'), 5)); requestAnimationFrame((time) => order.push('frame ' + time)); queueMicrotask(() => order.push('micro')); console.log('hello', { a: [1, 'x'] }, 2); console.error(new TypeError('bad').message)
globalThis.check_timers = () => {
  if (order.join() !== 'micro,a,i,b,frame 30,i') throw new Error('order was ' + order.join()); if (performance.now() !== 50) throw new Error('now was ' + performance.now())
};
globalThis.check_reject = () => {
  Promise.reject(new Error('lost')); const kept = Promise.reject(1); kept.catch(() => {}); (async () => { throw new TypeError('async') })()
};
globalThis.check_media = () => {
  globalThis.flips = []; const dense = matchMedia('(min-resolution: 2dppx)'); dense.addEventListener('change', (event) => flips.push(event.matches + ' ' + event.media)); matchMedia('(resolution: 1x)').onchange = (event) => flips.push('one ' + event.matches); if (devicePixelRatio !== 1 || dense.matches || !matchMedia('(resolution: 96dpi)').matches || matchMedia('(width <').matches) throw new Error('at 1x')
};
globalThis.check_changed = () => {
  if (devicePixelRatio !== 2 || !matchMedia('(max-resolution: 192dpi)').matches || !matchMedia('(resolution: 2x)').matches) throw new Error('at 2x'); if (flips.join() !== 'true (min-resolution: 2dppx),one false') throw new Error('flips were ' + flips.join())
};
globalThis.check_dev = () => {
  __ui.devMessage = (line) => { __ui.devSend('echo ' + line); Promise.resolve().then(() => __ui.devReload()) }
};
globalThis.check_clipboard = () => {
  globalThis.copied = []; navigator.clipboard.writeText('hi').then((value) => copied.push('wrote ' + value)); navigator.clipboard.readText().then((text) => { copied.push('read ' + text); return navigator.clipboard.readText() }).then((text) => copied.push('empty ' + JSON.stringify(text)))
};
globalThis.check_copied = () => {
  if (copied.join() !== 'wrote undefined,read from the system,empty ""') throw new Error('clipboard calls settled as ' + copied.join())
};
globalThis.check_form = () => {
  { const data = new FormData(); data.append('a', '1'); data.append('a', 2); data.append('f', new Blob(['xy'], { type: 'text/plain' })); data.set('a', '3'); const file = data.get('f'); if (!(file instanceof File) || file.name !== 'blob' || file.type !== 'text/plain' || file.size !== 2) throw new Error('blob entry'); if ([...data.keys()].join() !== 'a,f' || data.getAll('a').join() !== '3' || data.get('none') !== null) throw new Error('entries ' + [...data.keys()]); data.delete('f'); if (data.has('f')) throw new Error('delete'); const go = { localName: 'button', name: 'go', type: 'submit', value: 'yes' }; const form = { elements: [{ localName: 'input', name: 'q', type: 'text', value: 'hi' }, { localName: 'input', name: 'c', type: 'checkbox', checked: false }, { localName: 'input', name: 'd', type: 'checkbox', checked: true }, { localName: 'input', name: 'x', value: 'no', disabled: true }, { localName: 'select', name: 's', options: [{ value: '1', selected: false }, { value: '2', selected: true }] }, go] }; const sent = [...new FormData(form, go)].join('|'); if (sent !== 'q,hi|d,on|s,2|go,yes') throw new Error('form entries ' + sent); const named = new File(['Silk'], 'a.txt', { type: 'text/plain', lastModified: 5 }); if (named.name !== 'a.txt' || named.lastModified !== 5 || Object.prototype.toString.call(data) !== '[object FormData]') throw new Error('file') }
};
globalThis.check_image = () => {
  { const png = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,2,0,0,0,1,8,6,0,0,0,244,34,127,138,0,0,0,15,73,68,65,84,120,156,99,248,207,192,240,31,8,27,0,16,121,3,126,125,99,206,215,0,0,0,0,73,69,78,68,174,66,96,130]); if (__ui.imageDecode(png) !== 2 || __ui.geometry(0) !== 2 || __ui.geometry(1) !== 1) throw new Error('decoded size'); const pixels = new Uint8ClampedArray(8); __ui.imageTake(pixels); if (pixels.join() !== '255,0,0,255,0,255,0,128') throw new Error('pixels were ' + pixels.join()); if (__ui.imageDecode(new Uint8Array([60, 115, 118, 103])) !== 0) throw new Error('decoded text') }
};
globalThis.check_item = () => {
  globalThis.settled = []; const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255, 128]); if (!ClipboardItem.supports('image/png') || ClipboardItem.supports('text/rtf')) throw new Error('supports'); const item = new ClipboardItem({ 'text/plain': 'h\u00e9', 'text/html': new Blob(['<b>h\u00e9</b>'], { type: 'text/html' }), 'image/png': Promise.resolve(new Blob([png], { type: 'image/png' })) }); if (item.types.join() !== 'text/plain,text/html,image/png') throw new Error('types ' + item.types); navigator.clipboard.write([item]).then((value) => settled.push('wrote ' + value)); navigator.clipboard.write([new ClipboardItem({ 'text/rtf': 'x' })]).catch((error) => settled.push(error.name)); navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob(['not png']) })]).catch((error) => settled.push(error.name))
};
globalThis.check_reads = () => {
  navigator.clipboard.read().then(async (items) => { const item = items[0]; const html = await (await item.getType('text/html')).text(); const png = new Uint8Array(await (await item.getType('image/png')).arrayBuffer()); settled.push(items.length + ' ' + item.types.join() + ' ' + html + ' ' + png.join('.')); await item.getType('text/rtf').catch((error) => settled.push(error.name)); }); navigator.clipboard.read().then((items) => settled.push('empty ' + items.length))
};
globalThis.check_settled = () => {
  if (settled.join() !== 'NotAllowedError,DataError,wrote undefined,empty 0,1 text/html,image/png <i>x</i> 137.0.254,NotFoundError') throw new Error('clipboard items settled as ' + settled.join())
};
