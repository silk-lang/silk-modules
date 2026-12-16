'use strict';
// Local-only resolver coverage complementing the SilkJS UDP/TCP smoke test.
const assert=require('node:assert/strict');
const dns=require('node:dns');
const promises=require('node:dns/promises');
const udp=require('node:dgram').createSocket('udp4');

function record(type,data) {
  const h=Buffer.alloc(12);
  h.writeUInt16BE(0xc00c,0);
  h.writeUInt16BE(type,2);
  h.writeUInt16BE(1,4);
  h.writeUInt32BE(42,6);
  h.writeUInt16BE(data.length,10);
  return Buffer.concat([h,data]);
}
const address=record(1,Buffer.from([192,0,2,7]));
const alias=record(5,Buffer.from([3,119,119,119,192,12]));
const caa=record(257,Buffer.concat([Buffer.from([128,5]),Buffer.from('issueca.test')]));
udp.on('message',(q,peer)=>{
  const type=q.readUInt16BE(q.length-4);
  const a=Buffer.from(q);
  a.writeUInt16BE(0x8180,2);
  if(type===1) {
    // A reply with the wrong id, then one with a different question.
    const unrelated=Buffer.from(a);
    unrelated[0]^=1;
    udp.send(unrelated,peer.port,peer.address);
    const wrong=Buffer.from(a);
    wrong[13]^=2;
    udp.send(wrong,peer.port,peer.address);
  }
  const records=type===1?[address]:type===5?[alias]:type===257?[caa]:
    type===255?[address,alias]:[record(2,Buffer.from([192,255]))];
  a.writeUInt16BE(records.length,6);
  udp.send(Buffer.concat([a,...records]),peer.port,peer.address);
});
async function main(){
  assert.strictEqual(dns.promises,promises);
  promises.setDefaultResultOrder('ipv6first');
  assert.strictEqual(dns.getDefaultResultOrder(),'ipv6first');
  assert.deepStrictEqual(await promises.lookup('127.0.0.1',{all:true}),[{address:'127.0.0.1',family:4}]);
  assert.deepStrictEqual(await promises.lookup('::1'),{address:'::1',family:6});
  assert.strictEqual((await promises.lookup('localhost',4)).family,4);
  assert.throws(()=>dns.lookup('localhost',{hints:1},()=>{}),{code:'ERR_INVALID_ARG_VALUE'});
  assert.throws(()=>dns.lookup('localhost',{all:1},()=>{}),{code:'ERR_INVALID_ARG_TYPE'});
  const addresses=await promises.lookup('localhost',{family:6,all:true,hints:dns.V4MAPPED|dns.ALL});
  assert.ok(addresses.length&&addresses.every(a=>a.family===6));
  const service=await promises.lookupService('127.0.0.1',80);
  assert.ok(service.hostname&&service.service);
  const resolver=new promises.Resolver({timeout:1000,tries:1});
  const servers=['127.0.0.1:'+udp.address().port,'[::1]:5533'];
  resolver.setServers(servers);
  assert.deepStrictEqual(resolver.getServers(),servers);
  assert.throws(()=>resolver.setServers(['bad']),{code:'ERR_INVALID_IP_ADDRESS'});
  assert.deepStrictEqual(resolver.getServers(),servers);
  resolver.setServers([servers[0]]);
  resolver.setLocalAddress('127.0.0.1');
  const pending=resolver.resolve('test.invalid');
  assert.throws(()=>resolver.setServers([]),{code:'ERR_DNS_SET_SERVERS_FAILED'});
  assert.deepStrictEqual(await pending,['192.0.2.7']);
  assert.deepStrictEqual(await resolver.resolve('test.invalid','CNAME'),['www.test.invalid']);
  assert.deepStrictEqual(await resolver.resolveCaa('test.invalid'),[{critical:128,issue:'ca.test'}]);
  assert.deepStrictEqual(await resolver.resolveAny('test.invalid'),[
    {type:'A',address:'192.0.2.7',ttl:42},{value:'www.test.invalid',type:'CNAME'},
  ]);
  let bad;
  try { await resolver.resolveNs('test.invalid'); } catch (e) { bad=e.code; }
  assert.strictEqual(bad,'EBADRESP');
  dns.setServers([servers[0]]);
  const asyncHooks=require('node:async_hooks');
  const local=new asyncHooks.AsyncLocalStorage();
  const resources=[];
  const hook=asyncHooks.createHook({init(id,type){resources.push(type);}}).enable();
  const {PerformanceObserver}=require('node:perf_hooks');
  const entries=[];
  const monitor=new PerformanceObserver(list=>entries.push(...list.getEntries()));
  monitor.observe({type:'dns'});
  await new Promise((ok,no)=>local.run('query',()=>dns.resolve4('test.invalid',(err,result)=>{
    if(err)return no(err);
    assert.strictEqual(local.getStore(),'query');
    ok(result);
  })));
  await promises.lookup('localhost',4);
  await promises.lookupService('127.0.0.1',80);
  await new Promise(done=>setImmediate(done));
  hook.disable();
  monitor.disconnect();
  for(const type of ['QUERYWRAP','GETADDRINFOREQWRAP','GETNAMEINFOREQWRAP'])assert.ok(resources.includes(type));
  for(const name of ['queryA','lookup','lookupService'])
    assert.ok(entries.some(e=>e.name===name&&e.entryType==='dns'&&e.duration>=0));
  const first=promises.resolve4('test.invalid');
  promises.setServers([]);
  assert.deepStrictEqual(dns.getServers(),[]);
  assert.deepStrictEqual(await first,['192.0.2.7']);
  console.log('DNS system lookup, resolver isolation and packet validation passed');
}
udp.bind(0,'127.0.0.1',()=>{
  main().then(()=>udp.close(),err=>{udp.close();console.error(err.stack);process.exitCode=1;});
});
