import addon from "../build/napi/async.node";
import assert from "node:assert/strict";
const fatal=Error("handled");
let received;
process.once("uncaughtException",error=>{received=error});
addon.fatal(fatal);
assert.equal(received,fatal);
let scopes=0, events=[], rounds=0, passed=0;
assert.equal(addon.scopes(()=>++scopes),2);
addon.work(21,false).then(value=>{
  assert.equal(value.value,42);
  assert.equal(value.status,0);
  passed++;
});
addon.work(7,true).then(value=>{
  if(value.cancelStatus===0)assert.equal(value.status,11);
  else assert.equal(value.value,14);
  passed++;
});
addon.queue(value=>events.push(value),false).then(value=>{
  assert.equal(value.queueStatus,15);
  assert.equal(value.delivered,2);
  assert.equal(value.disposed,0);
  assert.equal(events.join(","),"1,2");
  passed++;
});
addon.queue(()=>{throw Error("aborted queue dispatched")},true).then(value=>{
  assert.equal(value.delivered,0);
  assert.equal(value.disposed,2);
  passed++;
});
addon.threaded(i=>{assert.equal(i,rounds++)},128).then(value=>{
  assert.equal(value.delivered,128);
  assert.equal(value.error,0);
  passed++;
});
addon.cleanup("../build/napi/cleanup.log");
process.on("exit",()=>{
  assert.equal(passed,5);
  console.log("worker cancellation, queue pressure, abort and",rounds,"libuv callbacks passed");
});
