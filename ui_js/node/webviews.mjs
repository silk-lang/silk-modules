import { imageRequest } from './bridge.mjs';

export async function installWebViews(host, chromium) {
  const views=new Map();
  function dimensions(node) {
    const request=Buffer.allocUnsafe(12);
    request.writeUInt32LE(node);
    request.writeUInt32LE(innerWidth,4);
    request.writeUInt32LE(innerHeight,8);
    const result=imageRequest(154,request);
    if (!result.length) throw new RangeError('Invalid WebView layout');
    const width=result.readUInt32LE(),height=result.readUInt32LE(4);
    if (width>4194304 || height>4194304 || width*height>4194288)
      throw new RangeError('WebView screenshot exceeds 16 MiB');
    return {width,height};
  }
  function event(id,code,text='',pixels) {
    if (code===14) {
      // npm core takes base64. The embedded core can use an ArrayBuffer.
      if (host.shellEvent.length<6) text+='\x1f'+pixels.toString('base64');
      else pixels=pixels.buffer.slice(pixels.byteOffset,pixels.byteOffset+pixels.byteLength);
    }
    host.shellEvent(20,id,code,0,text,pixels);
  }
  const browser=chromium ? await (await import('./chromium.mjs')).engine(event,dimensions) : null;

  function command(op,text) {
    const [key,name]=text.split('\x1f',2);
    const id=Number(key);
    if (op===40) views.set(id,{node:Number(name),width:0,height:0});
    const target=views.get(id);
    if (op===42 && name==='screenshot' && target) Object.assign(target,dimensions(target.node));
    const packet=Buffer.allocUnsafe(13+Buffer.byteLength(text));
    packet[0]=op;
    packet.writeUInt32LE(id,1);
    packet.writeUInt32LE(target?.width??0,5);
    packet.writeUInt32LE(target?.height??0,9);
    packet.write(text,13);
    const data=imageRequest(153,packet);
    if (op===41 || (op===40 && !data[0])) views.delete(id);
    return data;
  }
  function dispatch(data) {
    for (let at=1;at<data.length;) {
      const id=data.readUInt32LE(at),code=data.readUInt32LE(at+4);
      const n=data.readUInt32LE(at+8),size=data.readUInt32LE(at+12);
      at+=16;
      if (at+n+size>data.length) throw new RangeError('Invalid shell event');
      event(id,code,data.toString('utf8',at,at+n),data.subarray(at+n,at+n+size));
      at+=n+size;
    }
  }

  host.webViews=true;
  host.quit=code=>setImmediate(async ()=>{
    await browser?.close();
    host.flush();
    process.exit(Number(code)|0);
  });
  host.shell=(call,op,text)=>{
    if (op===45) host.quit(text);
    if (op<40 || op>44) return queueMicrotask(()=>host.shellAnswer(call,0));
    if (browser) {
      browser.send(op,text).then(value=>host.shellAnswer(call,value));
      return;
    }
    let data;
    try {
      data=command(op,text);
    } catch (error) {
      const [id,name,request]=text.split('\x1f',3);
      if (op!==42 || name!=='screenshot') throw error;
      return queueMicrotask(()=>{
        host.shellAnswer(call,0);
        event(+id,17,request+'\x1fscreenshot');
      });
    }
    queueMicrotask(()=>{
      host.shellAnswer(call,data[0]);
      dispatch(data);
    });
  };
}
