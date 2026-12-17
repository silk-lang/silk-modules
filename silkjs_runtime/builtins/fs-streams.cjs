// fs.createReadStream/createWriteStream events, ranges, encodings and errors; the expected
// output is Node 24's.
const fs=require('fs'),path=require('path'),os=require('os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fss-')),file=path.join(dir,'a.bin');
const data=Buffer.alloc(200000);for(let i=0;i<data.length;i++)data[i]=i*7&255;
const ev=[];
const w=fs.createWriteStream(file);
w.on('open',fd=>ev.push('wopen '+typeof fd)).on('ready',()=>ev.push('wready'));
w.write(data.subarray(0,100000));w.write(data.subarray(100000));w.end('tail',()=>{
  ev.push('wfinish '+w.bytesWritten);
  let n=0,chunks=0;const r=fs.createReadStream(file,{start:10,end:150009,highWaterMark:65536});
  r.on('open',()=>ev.push('ropen')).on('data',c=>{n+=c.length;chunks++}).on('end',()=>ev.push('end '+n+' '+chunks+' '+r.bytesRead)).on('close',()=>{
    ev.push('close');
    const r2=fs.createReadStream(path.join(dir,'missing'));
    r2.on('error',e=>{ev.push('err '+e.code);
      let s='';fs.createReadStream(file,{encoding:'hex',start:0,end:3}).on('data',d=>s+=d).on('end',()=>{ev.push(s);console.log(ev.join('\n'))});
    });
  });
});
try{fs.createReadStream(file,{start:5,end:1})}catch(e){ev.push('range '+e.code)}
