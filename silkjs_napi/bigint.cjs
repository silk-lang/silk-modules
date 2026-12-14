const assert=require("node:assert/strict");
const addon=require("../build/napi/interop.node");
for(const v of [0n,1n,-1n,(1n<<63n)-1n,-(1n<<63n),1n<<63n,(1n<<64n)-1n,1n<<64n,-(1n<<64n),
                0xaabbccddee0099112233445500000000000000000000n,-(1n<<1023n)+12345n]){
  const values=addon.limbs(v);
  assert.equal(values[0],v);
  assert.equal(values[1],BigInt.asIntN(64,v));
  assert.equal(values[2],BigInt.asUintN(64,v));
  assert.equal(values[3],values[1]===v);
  assert.equal(values[4],values[2]===v);
  console.log(values[0].toString(16),values[1].toString(),values[2].toString(),values[3],values[4]);
}
