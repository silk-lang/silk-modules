'use strict';
// Buffer and TextEncoder codecs: the same bytes and strings as Node.
const cases=['', 'abc', 'a\ud800b', '\udc00', 'é€😀x', 'x'.repeat(10)+'😀', 'ab\ud83d', '\u00ff\u0100'];
for(const s of cases){
 for(const e of ['utf8','latin1','ascii','utf16le']) console.log(e, JSON.stringify(s), Buffer.from(s,e).toString('hex'));
 for(const n of [0,1,2,3,4,5,11,12,13]){const b=Buffer.alloc(n);const w=b.write(s,'utf8');console.log('write',n,w,b.toString('hex'))}
}
const hi=Buffer.from([0x41,0xe9,0xff,0x7f,0x80,0x42]);
for(const e of ['latin1','ascii','utf8','binary']) console.log(e, JSON.stringify(hi.toString(e)));
console.log(new TextEncoder().encode('a\ud800😀').join(','));
console.log(JSON.stringify(new TextEncoder().encodeInto('é😀', new Uint8Array(3))));
