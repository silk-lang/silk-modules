// Fixed-width boundaries, multi-limb arithmetic, and conversions compared to Node.
const values=[0n,1n,-1n,2147483648n,-4294967296n,(1n<<63n)-1n,-(1n<<63n),
  1n<<63n,(1n<<64n)-1n,-(1n<<64n),1n<<64n,0xfedcba9876543210aabbccddeeff0042n,
  -0x123456789abcdef0ffffffffffffffffn,(1n<<257n)+13n,-(1n<<135n)+17n];
for(const x of values){
  const dec=x.toString(),hex=x.toString(16);
  if(BigInt(dec)!==x)throw Error("parse "+dec);
  console.log(dec,hex,x.toString(2),x.toString(36),(~x).toString());
  for(const bits of [0,1,7,32,63,64,65,123,128,255,310]){
    console.log(BigInt.asUintN(bits,x).toString(),BigInt.asIntN(bits,x).toString());
  }
  for(const y of values){
    console.log((x+y).toString(),(x-y).toString(),(x*y).toString(),x<y,x>=y);
    if(y!==0n)console.log((x/y).toString(),(x%y).toString());
    console.log((x&y).toString(),(x|y).toString(),(x^y).toString());
  }
  for(const shift of [0n,3n,31n,32n,67n,151n,-7n]){
    console.log((x<<shift).toString(),(x>>shift).toString());
  }
  const bytes=Buffer.alloc(8),view=new DataView(bytes.buffer,bytes.byteOffset,8);
  view.setBigUint64(0,x,true);
  console.log(view.getBigInt64(0,true).toString(),bytes.readBigUInt64LE().toString(),
    new BigUint64Array([x])[0].toString(),new BigInt64Array([x])[0].toString());
}
console.log((7n**55n).toString(),BigInt("0b100010101010").toString(),BigInt("0xff").toString(),BigInt(1e40).toString());
let counter=0xffffffffffffffffn;
const cell={value:-(1n<<95n)};
console.log((counter++).toString(),counter.toString(),(--cell.value).toString());
for(const value of [0n,1n,9007199254740993n,1n<<64n,1n<<1050n]){
 for(const other of [null,true,0.5,-1.5,9007199254740992,1e40,Infinity,-Infinity,NaN,"","0x01","9007199254740993","1.5"]){
   console.log(value==other,value<other,value>=other,other<=value,other>value);
 }
}
