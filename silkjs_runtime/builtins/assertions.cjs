'use strict';
// Use explicit checks so a broken assertion implementation cannot hide a failure.
const a = require('node:assert');
const s = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
function check(test,label) {if(!test) throw new Error('assert API: '+label);}
function fails(fn,operator,code='ERR_ASSERTION') {
  try {fn();} catch(e) {
    check(e.code===code && e.operator===operator,'wrong failure for '+operator+' ('+e+')');
    if(code==='ERR_ASSERTION') check(e instanceof a.AssertionError && e instanceof Error,'error prototype');
    return e;
  }
  throw new Error('expected failure for '+operator);
}
async function asyncFailure(task,operator,code) {
  let reason;
  try {await task;} catch(error) {reason=error;}
  return fails(()=>{throw reason;},operator,code);
}
async function main() {
  check(s===a.strict && s===s.strict && a===a.ok && s.ok===a && a!==s,'aliases');
  check(s.equal===a.strictEqual && s.notDeepEqual===a.notDeepStrictEqual,'method identity');
  a.equal(1,'1');
  a.equal(NaN,NaN);
  a.deepEqual({a:[1,null]},{a:['1',undefined]});
  a.notDeepEqual({a:1},{a:2});
  s.equal(NaN,NaN);
  s.notEqual(-0,0);
  fails(()=>s.equal(-0,0),'strictEqual');
  fails(()=>a.notEqual(1,'1'),'!=');
  fails(()=>a.notStrictEqual(NaN,NaN),'notStrictEqual');
  fails(()=>a.strictEqual(0),undefined,'ERR_MISSING_ARGS');
  fails(()=>a.partialDeepStrictEqual([1,2],[2,1]),'partialDeepStrictEqual');
  a.partialDeepStrictEqual({v:[1,{a:1,b:2},3],more:true},{v:[{b:2},3]});
  a.partialDeepStrictEqual(new Uint8Array([0,2,4,6]),new Uint8Array([2,6]));
  s.notDeepEqual([,],[undefined]);
  const symbol=Symbol('key');
  s.notDeepEqual({[symbol]:2},{});
  a.deepEqual({[symbol]:2},{});
  const first={}, second={};
  first.self=first; second.self=second;
  s.deepEqual(first,second);
  s.notDeepEqual(first,{self:{}});
  s.deepEqual(new Map([[{x:1},new Set([2,1])]]),new Map([[{x:1},new Set([1,2])]]));
  s.notDeepEqual(new Set([{},{}]),new Set([{},1]));
  s.notDeepEqual(new Uint16Array([2]),new Uint8Array([2,0]));
  const regex=/a/g;
  regex.lastIndex=1;
  s.notDeepEqual(regex,/a/g);
  s.notDeepEqual(new Error('x',{cause:1}),new Error('x',{cause:2}));
  class Box {constructor(){this.value=1;}}
  const custom=new a.Assert({skipPrototype:true,diff:'full'});
  custom.deepEqual(new Box(),{value:1});
  check(!isDeepStrictEqual(new Box(),{value:1}) && isDeepStrictEqual(new Box(),{value:1},true),'prototype option');
  const {deepStrictEqual}=custom;
  fails(()=>deepStrictEqual(new Box(),{value:1}),'deepStrictEqual');
  const detail=fails(()=>custom.equal(1,'1','test'),'strictEqual');
  check(detail.actual===1 && detail.expected==='1' && detail.diff==='full' && detail.message==="test\n\n1 !== \x271\x27\n" && !detail.generatedMessage,'AssertionError attributes');
  check(detail.toString()==="AssertionError [ERR_ASSERTION]: "+detail.message,'error text');
  check(fails(()=>a.fail(),'fail').message==='Failed','empty fail');
  fails(()=>a.Assert(),undefined,'ERR_CONSTRUCT_CALL_REQUIRED');
  fails(()=>new a.Assert({diff:'other'}),undefined,'ERR_INVALID_ARG_VALUE');
  fails(()=>a.ifError(0),'ifError');
  a.ifError(null);
  a.match('foo',/oo/);
  a.doesNotMatch('foo',/z/);
  fails(()=>a.doesNotMatch('foo',/foo/),'doesNotMatch');
  fails(()=>a.match(1,/1/),'match');
  fails(()=>a.match('x','x'),undefined,'ERR_INVALID_ARG_TYPE');
  const original=Object.assign(new TypeError('bad input'),{code:'E_INPUT',meta:{n:2}});
  const boom=()=>{throw original;};
  a.throws(boom,{message:/bad/,meta:{n:2}});
  a.throws(boom,TypeError);
  a.throws(boom,e=>e===original);
  a.throws(boom,/input/);
  a.throws(()=>{throw undefined;});
  fails(()=>a.throws(boom,RangeError),'throws');
  fails(()=>a.throws(boom,()=>1),'throws');
  fails(()=>a.throws(boom,{}),undefined,'ERR_INVALID_ARG_VALUE');
  fails(()=>a.throws(boom,'bad input'),undefined,'ERR_AMBIGUOUS_ARGUMENT');
  fails(()=>a.throws(()=>{}),'throws');
  fails(()=>a.doesNotThrow(boom,TypeError),'doesNotThrow');
  let caught;
  try {a.doesNotThrow(boom,RangeError);} catch(e) {caught=e;}
  check(caught===original,'unexpected error identity');
  caught=null;
  try {a.fail(original);} catch(e) {caught=e;}
  check(caught===original,'custom error identity');
  const calls=new a.CallTracker();
  const fn=calls.calls(function plus(n){return n+this.offset;},2);
  const target={offset:3};
  check(fn.call(target,1)===4 && calls.report()[0].actual===1,'tracking');
  const list=calls.getCalls(fn);
  check(Object.isFrozen(list) && list[0].thisArg===target && list[0].arguments[0]===1,'record');
  fails(()=>calls.verify(),undefined);
  fn.call(target,2);
  calls.verify();
  calls.reset();
  check(calls.getCalls(fn).length===0,'reset');
  await a.rejects(Promise.reject(original),{code:'E_INPUT'});
  await a.rejects(()=>Promise.reject(original),/input/);
  await a.doesNotReject(Promise.resolve(1));
  await asyncFailure(a.rejects(Promise.resolve(2)),'rejects');
  await asyncFailure(a.rejects(()=>1),undefined,'ERR_INVALID_RETURN_VALUE');
  await asyncFailure(a.doesNotReject(Promise.reject(original),TypeError),'doesNotReject');
  return 'SilkJS assertion checks passed';
}
main().then(result=>console.log(result),e=>{console.error(e);process.exitCode=1;});
