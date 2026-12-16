// Differential element, byte length, aliasing and growth checks against Node 24.
const types=require("node:util/types");
for(const C of [Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,
                Uint32Array,Float32Array,Float64Array,Float16Array]){
  if(!types["is"+C.name](new C(0)))throw Error(C.name);
  const large=new C(1234);large.fill(91,13,1230);
  if(large[12]!==0||large[1229]!==91||large[1230]!==0)throw Error("fill");
  const a=new C([-2,257,65537,1.5,2.5,-1.25]);
  const b=a.subarray(1,4),copy=b.slice();
  b[0]=23;
  a.set(a.subarray(0,3),1);
  console.log(C.name,C.BYTES_PER_ELEMENT,a.byteLength,a.length,b.byteOffset,a.join(","),copy.join(","));
  console.log(ArrayBuffer.isView(a),b.buffer===a.buffer,copy.buffer===b.buffer,a instanceof C);
  console.log(Buffer.from(a).toString("hex"),new Uint8Array(a).join(","),JSON.stringify(a));
  console.log(C.of(1,2,3).map(x=>x+5).join(","),C.from([1,2],x=>x*2).fill(-1,1).join(","));
}
const raw=new ArrayBuffer(16);
const words=new Uint16Array(raw);
const bytes=new Uint8Array(raw);
const view=new DataView(raw);
words[1]=0x1234;view.setUint32(4,0xdeadbeef,true);
console.log(bytes.join(","),view.getUint16(2,true),new Int32Array(raw)[1]);
words.set(bytes.subarray(2,7),1);
console.log(...words);
for(const C of [BigInt64Array,BigUint64Array]){
 const a=new C([0n,2n,0x100000001n]);
 const b=new DataView(a.buffer);
 b.setBigInt64(8,3n,true);
 console.log(C.name,a.length,a.byteLength,b.getBigUint64(8,true)===3n,a[2]===0x100000001n);
 const buf=Buffer.alloc(8);
 buf.writeBigInt64BE(-35n);
 console.log(buf.toString("hex"),buf.readBigInt64BE()===-35n);
}
const half=new Float16Array([0,1.00048828125,1.00146484375,65504,65520,0.000000059604644775390625,-0]);
console.log(new Uint16Array(half.buffer).join(","));
view.setFloat16(2,-1.25);console.log(view.getFloat16(2),bytes[2],bytes[3]);
const grow=new ArrayBuffer(8,{maxByteLength:32});
const track=new Float32Array(grow,4);
const fixed=new Float32Array(grow,4,1);
for(const n of [10,3,20]){grow.resize(n);console.log(track.length,track.byteLength,track.byteOffset,fixed.length)}
for(const invoke of [()=>new Uint16Array(raw,1),()=>new Float64Array(raw,0,9),()=>new Int16Array(new ArrayBuffer(3))]){
 try{invoke();throw Error("missing bounds check")}catch(e){console.log(e.name)}
}
// Every finite binary16 value, both infinities and both zeros must
// survive binary64 conversion. NaN payloads may be canonicalized.
const bits=new Uint16Array(1),float=new Float16Array(bits.buffer);
const again=new Float16Array(1),encoded=new Uint16Array(again.buffer);
for(let i=0;i<65536;i++){
  bits[0]=i;again[0]=float[0];
  if(i!==encoded[0]&&float[0]===float[0])throw Error("binary16 round trip "+i);
}
// A numeric literal predicate may avoid repeated callback frames. Captured
// values, callback side effects and a resized view still use full calls.
{
  const values=new Uint8Array([1,2,3]);
  console.log(values.every(x=>x!==9),values.every(x=>x===1),values.some(x=>x===3),values.some(x=>x===5));
  console.log(values.find(x=>x===2),values.findIndex(x=>x===2),values.findLast(x=>x!==3),values.findLastIndex(x=>x!==3));
  console.log(values.reduce((x,y)=>x+y),values.reduce((x,y)=>x+y,7),values.reduceRight((x,y)=>x*10+y));
  const selected=[];
  values.forEach(function(x,i,v){selected.push(this.tag,x,i,v===values)},{tag:'x'});
  console.log(selected.join());
  for(const name of ['every','some','find','findLast','findIndex','findLastIndex','reduce','reduceRight','forEach']){
    const fn=Uint8Array.prototype[name];
    try{fn.call([],()=>true);throw Error('missing brand check')}catch(e){console.log(fn.name,fn.length,e.name)}
  }
  const store=new ArrayBuffer(4,{maxByteLength:16}),view=new Uint8Array(store),seen=[];
  view.every((v,i)=>{seen.push(v);if(!i)store.resize(0);return true});
  console.log(seen.join(),new BigInt64Array([1n,2n]).every(x=>x!==1));
}
for(const C of [Uint8Array,Float32Array,BigInt64Array]){
 const a=C===BigInt64Array?new C([3n,2n,3n,1n]):new C([3,2,3,1])
 console.log(a.filter(x=>x===a[0]).join(),a.lastIndexOf(a[0]),a.lastIndexOf(a[0],0),a.lastIndexOf(a[0],-1))
 console.log(a.toSorted().join(),a.toReversed().join(),a.join(),a.reverse().join())
 console.log(Array.from(a.keys()).join(),Array.from(a.values()).join(),Array.from(a.entries()).join())
 console.log(a.toLocaleString())
}
