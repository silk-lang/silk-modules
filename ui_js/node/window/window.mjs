import { imageRequest, frame } from '../bridge.mjs';
import { setTimeout as wait } from 'node:timers/promises';

const mime=['text/plain','text/html','image/png'];
const empty=Buffer.alloc(0);
const rpc=(op,data=empty)=>imageRequest(op,data);
const send=(op,value)=>rpc(op,Buffer.from(String(value)));
function pair(a,b) {
  const data=Buffer.allocUnsafe(8);
  data.writeUInt32LE(a>>>0);
  data.writeUInt32LE(b>>>0,4);
  return data;
}

function clipboard(host) {
  host.clipboardWrite=(call,text)=>{
    send(133,text);
    queueMicrotask(()=>host.clipboard(call));
  };
  host.clipboardRead=call=>{
    const text=rpc(134).toString();
    queueMicrotask(()=>host.clipboard(call,text));
  };
  host.clipboardWriteItem=(call,header,body)=>{
    const prefix=Buffer.alloc(12,255);
    const entries=[empty,empty,empty];
    let at=0;
    for (const row of header.split('\n')) {
      const [type,n]=row.split(' ');
      const index=mime.indexOf(type);
      if (index!==-1) {
        prefix.writeUInt32LE(Number(n),4*index);
        entries[index]=Buffer.from(body.slice(at,at+Number(n)),'latin1');
      }
      at+=Number(n);
    }
    rpc(136,Buffer.concat([prefix,...entries]));
    queueMicrotask(()=>host.clipboard(call));
  };
  host.clipboardReadItem=call=>{
    const data=rpc(137);
    const lines=[];
    for (let i=0;i<mime.length;i++) {
      const n=data.readUInt32LE(4*i);
      if (n!==0xffffffff) lines.push(mime[i]+' '+n);
    }
    queueMicrotask(()=>host.clipboardItem(call,lines.join('\n'),data.toString('latin1',12)));
  };
}

import { installRetainedReads } from '../retained.mjs';
let invalidate;
let finished=false;
const desktop={
  setTitle:title=>{send(135,title);},
  resize:(width,height)=>{rpc(140,pair(width,height));},
  quit(code=0) { process.exitCode=code; finished=true; },
  requestClose:()=>{rpc(139);},
  toggleFullScreen:()=>{rpc(141);},
  minimize:()=>{rpc(142);},
  show:()=>{rpc(143);},
  hide:()=>{rpc(144);},
  readPixel:(x,y)=>rpc(138,pair(x,y)).readUInt32LE(),
};
function install() {
  invalidate=installRetainedReads();
  globalThis.desktop=desktop;
  globalThis.close=()=>desktop.quit();
  __ui.quit=desktop.quit;
  __ui.defineModule('@silkui/window','export const desktop=globalThis.desktop;');
  clipboard(__ui);
}

function poll() {
  let next=130;
  do {
    const [w,h,closed,rows]=JSON.parse(rpc(next).toString());
    next=0;
    if (rows.length || w!==innerWidth || h!==innerHeight) invalidate();
    if (w!==innerWidth || h!==innerHeight) {
      globalThis.innerWidth=w;
      globalThis.innerHeight=h;
      __ui.media?.();
      dispatchEvent(new Event('resize'));
    }
    for (const [kind,target,x,y,extra,preview] of rows) {
      const prevented=__ui.dispatch?.(kind,target,x,y,extra);
      if (preview) next=prevented ? 132 : 131;
    }
    if (closed) finished=true;
  } while (next);
}

async function run() {
  while (!finished) {
    await wait(16);
    frame();
    await Promise.resolve();
    poll();
  }
}

globalThis.__desktopAdapter={install,poll,run};
await import('../runner.mjs');
if (finished) process.exit(process.exitCode ?? 0);
