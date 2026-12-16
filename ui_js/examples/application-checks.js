// Browser-side assertions from the UI library fixture. Each group runs
// between native input or layout turns on the same VM and tree.
globalThis.turn = i => {
  if (i === 0) {
    if (log.join(';') !== 'root capture 1;button 10,50 true;root bubble 3') throw new Error('order was ' + log.join(';'));
    keepFocus = false;
  }
  if (i === 1) {
    log.length = 0; app.button.addEventListener('click', (event) => event.stopPropagation());
  }
  if (i === 2) {
    if (log.join(';') !== 'root capture 1;button 10,50 true') throw new Error('order was ' + log.join(';'));
  }
  if (i === 3) {
    if (typed !== 'hi|insertText|hi') throw new Error('typed was ' + typed);
  }
  if (i === 4) {
    if (lastKey !== 'Escape') throw new Error('key was ' + lastKey);
    app.field.value = ''; app.field.addEventListener('keydown', (event) => { if (event.key === 'Escape') event.preventDefault() });
  }
  if (i === 5) {
    if (app.field.value !== 'q') throw new Error('after a prevented key the field took ' + JSON.stringify(app.field.value));
    app.field.value = 'a\u{1F600}e\u0301\u6f22\u{1F468}\u200d\u{1F469}\u200d\u{1F467}z'; globalThis.stops = [];
  }
  if (i === 6) {
    stops.push(app.field.selectionStart);
  }
  if (i === 7) {
    if (stops.join() !== '0,1,3,5,6,14,15') throw new Error('caret stops were ' + stops);
    app.field.setSelectionRange(3, 6, 'backward'); if (app.field.selectionStart !== 3 || app.field.selectionDirection !== 'backward') throw new Error('selection was ' + app.field.selectionStart);
  }
  if (i === 8) {
    if (app.field.value.length !== 13 || app.field.selectionStart !== 4) throw new Error('typed over the selection: ' + app.field.value.length + ' ' + app.field.selectionStart);
    const turned = app.createBox({ position: 'absolute', left: 300, top: 200, width: 40, height: 20, transform: 'rotate(90deg)', transformOrigin: '50% 50%', transition: 'transform 1s linear(0, 0.5 25%, 1)' }); turned.addEventListener('click', () => { globalThis.turnedHit = true }); app.root.append(turned); globalThis.turned = turned;
  }
  if (i === 9) {
    if (!turnedHit) throw new Error('the turned box missed its click'); turned.remove();
    app.root.style.set({'--Native-Gap': '13px'}); app.button.style.set({width: 'calc(var(--Native-Gap) * 10)'});
  }
  if (i === 10) {
    app.root.style.set({'--Native-Gap': null}); app.button.style.set({width: 'var(--Native-Gap,120px)'});
  }
  if (i === 11) {
    log.length = 0; app.root.addEventListener('click', () => { throw new Error('boom') }, true);
  }
  if (i === 12) {
    globalThis.warnings = []; console.warn = (m) => warnings.push(m); app.button.setAttribute('role', 'fancy switch checkbox'); app.button.setAttribute('aria-label', 'Save'); app.button.setAttribute('aria-checked', 'true'); app.button.setAttribute('aria-valuenow', 3); app.button.setAttribute('aria-valuemax', 5); app.button.setAttribute('ariaLevel', 2); app.button.setAttribute('aria-live', 'assertive'); app.button.setAttribute('aria-pressed', 'mixed'); if (warnings.length !== 0) throw new Error('warned ' + warnings);
  }
  if (i === 13) {
    app.button.setAttribute('role', 'scrollbar'); if (warnings.length !== 0) throw new Error('scrollbar warned');
  }
  if (i === 14) {
    app.button.setAttribute('role', 'fancy'); if (warnings.length !== 1) throw new Error('an unknown role must warn');
  }
  if (i === 15) {
    log.length = 0; app.button.remove();
  }
  if (i === 16) {
    if (app.root.childNodes.length !== 1 || app.button.parentNode !== null) throw new Error('the JavaScript tree kept the button');
  }
  if (i === 17) {
    if (!log.includes("button 10,50 true")) throw Error("listener skipped after an exception");
    let message;
    try { app.root.setAttribute("nope", 1); } catch (e) { message = e.name + ": " + e.message; }
    if (message !== "TypeError: the tree has no attribute 'nope'") throw Error("unknown attribute: " + message);
  }
};
import { memoryUsage } from '@silkui/core'; const before = memoryUsage(); if (!before || !(before.footprint > 0) || before.processes !== 1) throw new Error('memoryUsage gave ' + JSON.stringify(before)); const kept = new Uint8Array(8 * 1024 * 1024); for (let i = 0; i < kept.length; i += 4096) kept[i] = 1; globalThis.kept = kept; const after = memoryUsage(); globalThis.kept = null; if (!(after.footprint >= before.footprint + 4 * 1024 * 1024)) throw new Error('memoryUsage went from ' + before.footprint + ' to ' + after.footprint);
__ui.reportFrames([8,30,9,8.5],2);
import { frameStats } from '@silkui/core'; const s = frameStats(); if (s.frames !== 4 || s.dropped !== 2 || s.p50 !== 8.5 || s.p95 !== 30 || s.max !== 30 || !(s.fps >= 0)) throw new Error('frameStats gave ' + JSON.stringify(s)); const t = frameStats(); if (t.frames !== 0 || t.dropped !== 0 || t.max !== 0) throw new Error('frameStats gave again ' + JSON.stringify(t));
