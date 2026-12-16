const assert = require('node:assert/strict');
const http = require('node:http');
const server = http.createServer((request,response)=>{
  if(request.url==='/redirect'){
    response.writeHead(307,{location:'/echo'});response.end();return
  }
  if(request.url==='/slow'){
    response.writeHead(200);response.write('prefix');return
  }
  let text='';
  request.on('data',chunk=>{text+=chunk});
  request.on('end',()=>{
    response.writeHead(200,{'set-cookie':['left=x','right=y'],'content-type':'application/json'});
    response.end(JSON.stringify({method:request.method,text}))
  })
});
server.listen(0,'127.0.0.1',async()=>{
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const r=await fetch(base+'/redirect',{method:'POST',body:'replayed'});
    assert.equal(r.status,200);assert.equal(r.redirected,true);
    assert.deepEqual(r.headers.getSetCookie(),['left=x','right=y']);
    assert.deepEqual(await r.json(),{method:'POST',text:'replayed'});
    const controller=new AbortController();
    const res=await fetch(base+'/slow',{signal:controller.signal});
    const reader=res.body.getReader();
    const first=await reader.read();
    assert.equal(new TextDecoder().decode(first.value),'prefix');
    const reason=new Error('cancel');controller.abort(reason);
    await assert.rejects(reader.read(),e=>e===reason);
    console.log('fetch transport passed')
  }catch(e){console.error(e.name,e.message,e.cause?.message,e.stack);process.exitCode=1}
  finally{server.closeAllConnections();server.close()}
});
