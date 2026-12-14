// Adapted from js_bound_functions_tests.silk and js_function_invoke_tests.silk.
function check(ok,msg){ if (!ok) throw new Error(msg) }
function caught(fn){ try { fn() } catch(e) { return e.name||e } return 'ok' }

const self={x:4}
function ledger(a,b,c){return this.x*1000+(a||0)*100+(b||0)*10+(c||0)}
function mapped(a,b,c){a=7;return ledger.apply(self,arguments)}
function unmapped(a,b,c){'use strict';a=7;return ledger.apply(self,arguments)}
check(ledger.apply(self,[1,2,3])===4123&&ledger.apply(self,[,2,])===4020,'dense and sparse')
check(ledger.apply(self,new Uint8Array([1,2,3]))===4123,'typed')
check(mapped(1,2,3)===4723&&unmapped(1,2,3)===4123,'mapped arguments')
let reads=''
const arraylike={
  get length(){reads+='1';return 3},
  get 0(){reads+='2';this[1]=7;return 1},
  1:2,get 2(){reads+='4';return 3}
}
check(ledger.apply(self,arraylike)===4173&&reads==='124','read order')
const lengthMutation={get length(){this[1]=7;return 3},0:1,1:2,2:3}
check(Reflect.apply(ledger,self,lengthMutation)===4173,'length mutation')
const coerced={length:{valueOf(){reads+='5';return 3.9}},0:1,1:2,2:3}
check(Reflect.apply(ledger,self,coerced)===4123&&reads==='1245','length coercion')
const dense=[1,2,3]
Object.defineProperty(dense,'0',{get(){dense[1]=9;return 8}})
check(ledger.apply(self,dense)===4893,'observable index')
check(ledger.apply(self,null)===4000&&ledger.apply(self,undefined)===4000,'nullish')
check(caught(()=>Reflect.apply(ledger,self,null))==='TypeError'&&caught(()=>ledger.apply(self,3))==='TypeError','primitive')
check(caught(()=>Reflect.apply(0,self,{get length(){throw 707}}))==='TypeError','callability before length')
for(const length of [1000000,4294967296,Infinity])check(caught(()=>ledger.apply(self,{length}))==='RangeError','huge')
check(ledger.apply(self,{length:-1})===4000&&ledger.apply(self,{length:0})===4000,'clamp')
let calls=0
function collect(a,b){calls++;return a+b}
const reentrant={length:2,0:'before',get 1(){delete this[0];return collect.apply(null,['after','!'])}}
check(collect.apply(null,reentrant)==='beforeafter!'&&calls===2,'reentry')
check(caught(()=>collect.apply(null,{get length(){throw 707}}))===707&&calls===2,'length throw')
check(caught(()=>collect.apply(null,{length:2,0:'before',get 1(){throw 707}}))===707&&calls===2,'element throw')
check(caught(()=>(()=>{throw 909}).apply(null,[1,2]))===909,'consumer throw')

function T(a,b,c,d,e){this.values=[a,b,c,d,e].filter(x=>x!==undefined).join('');this.seen=new.target}
function Other(){}
const r=Reflect.construct(T,[1,2,3],Other)
check(r.values==='123'&&r.seen===Other&&Object.getPrototypeOf(r)===Other.prototype,'newTarget')
check(ledger.call(self,1,2,3)===4123&&ledger.call(self)===4000,'call tail')
function digits(a,b,c,d,e){return this.x+[...arguments].join('')}
const one=digits.bind(self,1,2),two=one.bind({x:8},3)
check(one.call({x:9},5,6)==='41256'&&two(5,6)==='412356','prefix and receiver')
check(one.length===3&&two.length===2&&two.name==='bound bound digits','name and length')
for(const key of ['name','length']){
  const d=Object.getOwnPropertyDescriptor(two,key)
  check(d.configurable&&!d.enumerable&&!d.writable,'descriptor')
}
const B=T.bind(self,1,2),C=B.bind({},3)
const b=new B(5,6),c=new C(5,6),z=Reflect.construct(C,[5,6],Other)
check(b.values==='1256'&&b.seen===T&&b instanceof T&&b instanceof B,'bound constructor')
check(c.values==='12356'&&c.seen===T&&c instanceof C,'rebound constructor')
check(z.values==='12356'&&z.seen===Other&&Object.getPrototypeOf(z)===Other.prototype,'bound alternate target')
const arrow=(()=>{}).bind(null)
check(caught(()=>new arrow())==='TypeError','non-constructible')
function lexical(){this.get=()=>()=>new.target}
check(new lexical().get()()===lexical,'captured new.target')
class Base { constructor(){this.b=new.target} }
class Derived extends Base { constructor(){super();this.d=new.target} }
const instance=new Derived()
check(instance.b===Derived&&instance.d===Derived,'derived new.target')
function f(){}
const inherited={get length(){throw 70}}
delete f.length
Object.setPrototypeOf(f,inherited)
const without=Function.prototype.bind.call(f,null)
check(without.length===0&&Object.getPrototypeOf(without)===inherited,'no own length')
function testLength(value,expected){
  function target(){}
  Object.defineProperty(target,'length',{value})
  check(Object.is(target.bind(null,1,2).length,expected),'raw length '+expected)
}
testLength(5.9,3);testLength(NaN,0);testLength(Infinity,Infinity);testLength(-Infinity,0)
testLength(-0,0);testLength({valueOf(){throw 77}},0);testLength(4294967297,4294967295)
function getter(){}
let log=''
Object.defineProperty(getter,'length',{get(){log+='L';Object.defineProperty(getter,'name',{get(){log+='N';return 'ok'}});return 4}})
check(getter.bind(null).name==='bound ok'&&log==='LN','getter order')
Object.defineProperty(getter,'length',{get(){log+='L';throw 707}})
check(caught(()=>getter.bind(null))===707&&log==='LNL','length exception')
Object.defineProperty(getter,'length',{value:1})
Object.defineProperty(getter,'name',{get(){log+='N';throw 707}})
check(caught(()=>getter.bind(null))===707&&log==='LNLN','name exception')
Object.defineProperty(getter,'name',{value:Symbol()})
check(getter.bind(null).name==='bound ','symbol name')
Object.defineProperty(getter,'name',{value:'a\0\ud800'})
check(getter.bind(null).name==='bound a\0\ud800','UTF16 name')
check(caught(()=>Function.prototype.bind.call({get length(){throw 707}},null))==='TypeError','noncallable bind')
class Required extends Base { constructor(){} }
class Invalid extends Base { constructor(){super();return 5} }
class Duplicate extends Base { constructor(){super();super()} }
check(caught(()=>new Required())==='ReferenceError'&&caught(()=>new Invalid())==='TypeError','derived return')
check(caught(()=>new Duplicate())==='ReferenceError','duplicate super')
class Container extends Array { constructor(...items){super(...items);this.label='ok'} }
const container=new Container(1,2,3)
check(Array.isArray(container)&&container instanceof Container&&container.length===3&&container.label==='ok','native array base')
class Diagnostic extends Error { constructor(msg){super(msg);this.name='Diagnostic'} }
const error=new Diagnostic('failure')
check(error instanceof Error&&error instanceof Diagnostic&&String(error)==='Diagnostic: failure','native error base')
const getterError=new TypeError({toString(){return 'problem'}})
check(!Object.hasOwn(getterError,'name')&&getterError.message==='problem'&&getterError instanceof TypeError,'error prototype')
check([1,2].at(-1)===2&&'text'.at(-2)==='x'&&[1].at(1)===undefined&&[1].at(Infinity)===undefined,'relative indexing')
check(Array.prototype.at.call({0:'k',length:{valueOf(){return 1}}},-1)==='k','generic relative indexing')
console.log('invocation passed')
