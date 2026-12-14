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
