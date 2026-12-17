'use strict';
// Prints the same lines under Node: EventEmitter layout, ordering and errors.
const EventEmitter = require('events');
const { once, on, errorMonitor, captureRejectionSymbol, getEventListeners, setMaxListeners, getMaxListeners, listenerCount } = EventEmitter;
const log = (...a) => console.log(a.map((v) => typeof v === 'symbol' ? v.toString() : typeof v === 'object' ? JSON.stringify(v) : String(v)).join(' '));
const e = new EventEmitter();
log('own', Object.keys(e).join(','), e._eventsCount, typeof e._events, e.getMaxListeners());
const seen = [];
e.on('newListener', (t) => seen.push('new:' + String(t)));
e.on('removeListener', (t) => seen.push('rm:' + String(t)));
const a = () => seen.push('a'), b = () => seen.push('b');
e.on('x', a); e.prependListener('x', b); e.once('x', () => seen.push('once'));
e.prependOnceListener('x', () => seen.push('ponce'));
log('names', e.eventNames().map(String).join(','), e.listenerCount('x'), e.listenerCount('x', a), listenerCount(e, 'x'));
e.emit('x'); e.emit('x');
log('seen', seen.join(','));
log('raw', e.rawListeners('x').length, e.listeners('x').length);
e.off('x', a); e.removeAllListeners('x');
log('after', seen.slice(-3).join(','), e.listenerCount('x'), Array.isArray(e._events.x), e.eventNames().length);
// errors
for (const bad of [undefined, 1, 'str', {}, null]) { try { e.on('y', bad); } catch (err) { log('err', err.code, err.name, err.message); } }
try { new EventEmitter().emit('error', new Error('boom')); } catch (err) { log('thrown', err.message); }
try { new EventEmitter().emit('error', 42); } catch (err) { log('thrown', err.code, err.message, err.context); }
try { new EventEmitter().emit('error'); } catch (err) { log('thrown', err.code, err.message); }
const m = new EventEmitter(); m.on(errorMonitor, (er) => log('monitor', er.message)); m.on('error', (er) => log('handled', er.message)); m.emit('error', new Error('mon'));
try { e.setMaxListeners(-1); } catch (err) { log('max', err.code, err.message); }
try { EventEmitter.defaultMaxListeners = 'x'; } catch (err) { log('dmax', err.code); }
log('defaults', EventEmitter.defaultMaxListeners, EventEmitter.captureRejections, typeof captureRejectionSymbol, String(captureRejectionSymbol), String(errorMonitor), EventEmitter.usingDomains);
// legacy inheritance
function Legacy() { EventEmitter.call(this); } Object.setPrototypeOf(Legacy.prototype, EventEmitter.prototype);
const l = new Legacy(); l.on('z', (v) => log('legacy', v)); l.emit('z', 5);
class Sub extends EventEmitter { constructor() { super({ captureRejections: true }); } }
const s = new Sub(); s.on('error', (er) => log('captured', er.message)); s.on('p', async () => { throw new Error('async'); }); s.emit('p');
// warning
process.on('warning', (w) => log('warning', w.name, w.count, String(w.type)));
const w = new EventEmitter(); w.setMaxListeners(1); w.on('q', a); w.on('q', b);
log('emit returns', w.emit('q'), w.emit('none'));
log('getMax', getMaxListeners(w), typeof setMaxListeners, getEventListeners(w, 'q').length);
// static once / on
(async () => {
  const t = new EventEmitter();
  setTimeout(() => t.emit('ready', 1, 2), 1);
  log('once', await once(t, 'ready'));
  const it = on(t, 'tick');
  setTimeout(() => { t.emit('tick', 1); t.emit('tick', 2); t.emit('error', new Error('stop')); }, 1);
  try { for await (const v of it) log('tick', v); } catch (err) { log('on error', err.message); }
  log('left', t.listenerCount('tick'), t.listenerCount('error'));
  const it2 = on(t, 'tock'); setTimeout(() => { t.emit('tock', 'a'); it2.return(); }, 1);
  for await (const v of it2) log('tock', v);
  log('done');
})();
