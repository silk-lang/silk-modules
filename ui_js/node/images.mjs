import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { imageRequest } from './bridge.mjs';
const pending = new WeakMap();
const bytes = data=>Buffer.from(data.buffer,data.byteOffset,data.byteLength);
const idBytes = id=>{ const data=Buffer.allocUnsafe(4); data.writeUInt32LE(id); return data; };
export function release(node) {
  pending.delete(node);
  imageRequest(128,idBytes(node.nodeId));
}
export function attachCanvas(node) {
  const snapshot = ()=>{
    if (!node.width || !node.height) return null;
    const rgba=node.getContext('2d').getImageData(0,0,node.width,node.height);
    const n=__ui.pngEncode(node.width,node.height,rgba.data);
    if (!n) return null;
    const png=Buffer.allocUnsafe(n);
    __ui.pngTake(png);
    return png;
  };
  node.toDataURL=()=>{
    const png=snapshot();
    return png ? 'data:image/png;base64,'+png.toString('base64') : 'data:,';
  };
  node.toBlob=callback=>{
    const png=snapshot();
    queueMicrotask(()=>callback(png ? new Blob([png],{type:'image/png'}) : null));
  };
}
async function fromUrl(src) {
  const url=new URL(src,pathToFileURL(process.argv[1]));
  if (url.protocol==='file:') return readFile(url);
  const response=await fetch(url);
  if (!response.ok) throw new Error('Image fetch failed: '+response.status);
  return response.arrayBuffer();
}
class ImageBitmap {
  constructor(pixels) { this._pixels=pixels; }
  get width() { return this._pixels?.width??0; }
  get height() { return this._pixels?.height??0; }
  close() { this._pixels=null; }
}
export function installImages(host) {
  const raw=host.imageDecode;
  host.imageDecode = view=>{
    if (view?._kind!==3) return raw(view);
    return pending.get(view) ?? Promise.reject(new Error("Missing image source"));
  };
  host.imageSource = (node,src,resource)=>{
    if (pending.has(node)) release(node);
    node.complete=!src;
    node.naturalWidth=node.naturalHeight=0;
    node._pixels=null;
    if (!src) return;
    const load=()=>fromUrl(src).then(data=>host.imageDecodeAsync(data));
    const decoded=resource ? resource.decoded??=load() : load();
    const promise=decoded.then(image=>{
      if (pending.get(node)!==promise) throw new DOMException('Image superseded','AbortError');
      const header=Buffer.allocUnsafe(12);
      header.writeUInt32LE(node.nodeId);
      header.writeUInt32LE(image.width,4);
      header.writeUInt32LE(image.height,8);
      if (imageRequest(129,Buffer.concat([header,bytes(image.data)]))[0]!==1) throw new Error("Upload failed");
      node.naturalWidth=image.width;
      node.naturalHeight=image.height;
      node._pixels=image;
      node.complete=true;
      host.dispatch(17,node.nodeId,image.width,image.height);
    });
    pending.set(node,promise);
    promise.catch(error=>{
      if (pending.get(node)!==promise) return;
      node.complete=true;
      host.dispatch(18,node.nodeId,0,0,{error});
    });
  };
  globalThis.ImageBitmap=ImageBitmap;
  globalThis.createImageBitmap=async source=>{
    let image;
    if (source instanceof Blob) image=await host.imageDecodeAsync(await source.arrayBuffer());
    else if (source?.getContext && source._kind===5) image=source.getContext('2d').getImageData(0,0,source.width,source.height);
    else image=source?._pixels ?? source;
    if (!image?.data || !image.width || !image.height) throw new TypeError("Image is unavailable");
    return new ImageBitmap({width:image.width,height:image.height,data:new Uint8ClampedArray(image.data)});
  };
}
