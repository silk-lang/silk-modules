'use strict';
const assert=require('node:assert/strict');
if(process.argv[2]==='--ipc-echo'){
  process.on('message',message=>process.send({text:message.text,count:message.count+1}));
}else{
  const {fork}=require('node:child_process');
  const child=fork(__filename,['--ipc-echo'],{silent:true});
  const text='α'.repeat(36000);
  const limit=setTimeout(()=>{throw new Error('IPC channel stalled');},5000);
  let messages=0;
  child.on('message',reply=>{
    assert.strictEqual(reply.count,++messages);
    assert.strictEqual(reply.text,text);
    if(messages===3)child.disconnect();
  });
  child.on('exit',code=>{
    clearTimeout(limit);
    assert.strictEqual(code,0);
    assert.strictEqual(messages,3);
    assert.strictEqual(child.connected,false);
    console.log('Fork JSON IPC framing and disconnect passed');
  });
  for(let count=0;count<3;count++)child.send({count,text});
}
