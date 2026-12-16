const root="../build/napi/";
function check(b,message){ if(!b)throw Error(message); }
function caught(fn){ try{ fn() }catch(e){ return e } throw Error("expected exception"); }
for(const name of ["version","v8","missing"]){
  const failed=caught(()=>napiRequire(root+name+".node"));
  check(failed.code==="ERR_DLOPEN_FAILED","load "+name);
}
const reg=napiRequire(root+"registration.node");
check(reg.registration==="legacy-napi","registration");
const addon=napiRequire(root+"values.node");
check(napiRequire(root+"values.node")===addon,"require cache");
check(addon.moduleFilename.startsWith("file:///")&&addon.moduleFilename.endsWith("/build/napi/values.node"),"filename");
const p=addon.primitives();
check(p.text==="A\x00😀"&&p.latin==="\xff\x00z","Unicode");
check(p.big===-0x123456789abcdef0ffffffffffffffffn&&p.min===-(1n<<63n),"wide bigint");
check(p.date.getTime()===123456789&&p.symbol===Symbol.for("silk.fixture"),"date or symbol");
const v=new addon.NativeValue(17);
check(v.value===17&&v.check()&&v.constructor===addon.NativeValue,"constructor");
v.value=29;
check(v.value===29,"setter");
check(Object.getOwnPropertyDescriptor(addon.NativeValue.prototype,"value").enumerable,"enumerable accessor");
check(!Object.getOwnPropertyDescriptor(addon.NativeValue.prototype,"check").enumerable,"enumerable method");
const l=napiRequire(root+"lifetime.node");
check(l.primitive(5)===5&&l.scoped(a=>a,v)===v&&l.hold(v,1)===v&&l.current()===v,"lifetime");
const receiver={};
check(addon.invoke(function(arg){return this===arg},receiver),"receiver");
const thrown=new Error("throw test");
check(caught(()=>addon.invoke(()=>{throw thrown},receiver))===thrown,"exception identity");
check(Object.getPrototypeOf(addon.external())===null,"external");
addon.removeWrap(v);
caught(()=>v.check.call({}));
check(addon.pendingPrimitives(new Error("pending identity")),"pending exception");
const obj=Object.create({inherited:true,shadow:true});
obj[3]="indexed"; obj.own=true;
Object.defineProperty(obj,"shadow",{value:false});
obj[Symbol("ignored")]=true;
const keys=addon.keys(obj);
check(keys[0]===3&&keys[1]==="own"&&keys[2]==="inherited"&&keys.length===3,"keys "+keys.join(","));
const mem=addon.buffers();
check(mem.view[0]===1234&&Buffer.isBuffer(mem.buffer)&&mem.buffer.buffer===mem.backing,"buffer");
check(mem.dataView.buffer===mem.backing&&mem.external[1]===42,"external view");
mem.buffer[0]=55; mem.external[2]=88;
check(new Uint8Array(mem.backing)[4]===55&&mem.view[0]===1079&&mem.external[2]===88,"shared backing");
addon.detach(mem.backing);
check(mem.backing.byteLength===0&&mem.view.length===0,"detached");
const interop=napiRequire(root+"interop.node");
check(interop.latin==="a\x00\xff"&&interop.wide==="€😀","external strings");
check(interop.array instanceof Int32Array&&interop.array.length===1000000&&
  interop.array.byteOffset===8&&interop.array[999999]===-123456,"large native array");
check(interop.run("globalThis.nativeScript=21; nativeScript*2")===42,"run script");
check(caught(()=>interop.run("const ;")).name==="SyntaxError","run script syntax");
const backing=new ArrayBuffer(8);
for(const V of [Uint8Array,DataView,Uint8ClampedArray]){
  const view=new V(backing,3,4);
  check(interop.view(view,backing)===backing,"view owner");
  check(new Uint8Array(backing)[5]===(V===DataView?83:32),"native write");
}
for(let i=0;i<20000;i++)check(l.primitive(i)===i,"scoped slot reuse");
check(l.current()===v,"held value after slot reuse");
const ts=napiRequire(root+"threadsafe.node");
ts.hold(true);ts.abort();napiPump();
let rounds=0, ordered=true;
ts.pingpong(i=>{if(i!==rounds++)ordered=false;ts.answer()},2000);
while(napiPump()){}
check(ordered&&rounds===2000,"threadsafe rounds");
globalThis.afterTrace=()=>{
  check(l.current()===v&&l.stats()===0,"strong reference survived sweep");
  check(p.big===-0x123456789abcdef0ffffffffffffffffn,"wide constant survived sweep");
  check(addon.primitives().big===p.big,"fresh handle after sweep");
  ts.hold(false);
  return true;
};
print("Node-API values, lifetime, registration and 2000 threaded callbacks passed");
