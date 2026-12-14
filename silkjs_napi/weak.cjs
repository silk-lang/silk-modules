const assert=require("node:assert/strict");
const lifetime=require("../build/napi/lifetime.node");
let done=0;
let target={name:"held"};
target.self=target;
lifetime.hold(target,1);
target=null;
gc();
setImmediate(()=>{
  assert.equal(lifetime.stats(),0);
  assert.equal(lifetime.current().name,"held");
  assert.equal(lifetime.unref(),0);
  let attempts=0;
  function collect(){
    gc();
    setImmediate(()=>{
      if(lifetime.stats()===0&&++attempts<20)return collect();
      assert.equal(lifetime.stats(),1);
      assert.equal(lifetime.current(),undefined);
      gc();
      setImmediate(()=>{
        assert.equal(lifetime.stats(),1);
        done++;
      });
    });
  }
  collect();
});
const {weak}=require("../build/napi/interop.node");
for(const v of [3,true,"s",0n,undefined,null])assert.equal(weak(v),undefined);
let symbol=Symbol("private");
assert.equal(weak(symbol),symbol);
const key={};
key[symbol]=true;
symbol=null;
gc();
setImmediate(()=>{
  assert.equal(typeof weak(),"symbol");
  delete key[weak()];
  gc();
  setImmediate(()=>{
    assert.equal(weak(),undefined);
    weak(Symbol.for("registered"));
    gc();
    setImmediate(()=>{
      assert.equal(weak(),Symbol.for("registered"));
      done++;
    });
  });
});
process.on("exit",()=>{
  assert.equal(done,2);
  console.log("weak primitives, cycles, symbols and single finalization passed");
});
