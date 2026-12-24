'use strict';
// Ticks queued by a promise job wait until the microtask queue drains, as in Node.
const out=[];process.nextTick(()=>{out.push('tick');process.nextTick(()=>out.push('nested'))});Promise.resolve().then(()=>{out.push('promise');process.nextTick(()=>out.push('promise-tick'))});queueMicrotask(()=>out.push('microtask'));setTimeout(()=>console.log(out.join(' ')),8);
