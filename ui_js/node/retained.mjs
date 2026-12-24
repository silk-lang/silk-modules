// Optional retained DOM reads for a NodeApp Platform. The platform supplies
// rectangle and hit-test requests for an up-to-date layout. Call before
// loading @silkui/core so it gets the wrapped __silkUI entry point.
import { imageRequest, nodeById, onMutation, geometryValues } from './bridge.mjs';
// Read boxes from the retained tree. Keep the revision check local for
// repeated DOM reads in the same JavaScript turn. Bulk reads amortize the
// round trip for observers and elementFromPoint.
export function installRetainedReads() {
  let revision=0, styleRevision=0;
  const raw=globalThis.__silkUI;
  const styles=new Map();
  const invalidate=code=>{ revision++; if (code!==13) styleRevision++; };
  onMutation(invalidate);
  const rect=id=>{
    const packet=Buffer.allocUnsafe(4);
    packet.writeUInt32LE(id>>>0);
    const result=imageRequest(145,packet);
    if (result.byteOffset%4===0) return new Float32Array(result.buffer,result.byteOffset,result.length/4);
    return new Float32Array(Uint8Array.from(result).buffer);
  };
  globalThis.__silkUI=(op,...args)=>{
    if (op===116) return revision;
    if (op===115) {
      let bulk;
      const rows=[];
      let reads=0;
      return new Proxy(rows,{get(target,key) {
        if (typeof key==='symbol') return target[key];
        const id=Number(key);
        if (!Number.isInteger(id) || id<0) return target[key];
        if (target[id]) return target[id];
        if (++reads===4) bulk=rect(-1);
        return target[id]=bulk?bulk.subarray(id*8,id*8+8):rect(id);
      }});
    }
    if (op===112) {
      const key=args[0]._id+' '+args[1]+' '+args[2]+' '+args[3];
      const cached=styles.get(key);
      if (cached?.revision===styleRevision) return cached.value;
      const value=raw(op,...args);
      if (styles.size>=8192) styles.clear();
      styles.set(key,{revision:styleRevision,value});
      return value;
    }
    return raw(op,...args);
  };
  __ui.computed=(id,name)=>{
    const node=nodeById(id);
    return node && raw(112,node,name,innerWidth,innerHeight);
  };
  __ui.hit=(x,y)=>{
    const args=Buffer.allocUnsafe(8);
    args.writeFloatLE(x);
    args.writeFloatLE(y,4);
    const id=imageRequest(146,args).readUInt32LE();
    return id===0xffffffff ? 0 : id;
  };
  __ui.hitTestAt=(x,y)=>nodeById(__ui.hit(x,y)) ?? null;
  let cached=-1, layout;
  const box=id=>{
    if (cached!==revision) {
      layout=__silkUI(115);
      cached=revision;
    }
    return layout[id];
  };
  numericReads(box);
  return invalidate;
}


// The full npm core passes numeric IDs and reads results back through
// __ui.geometry. The same buffer serves Canvas and image decode calls.
function numericReads(box) {
  __ui.rect=__ui.rects=id=>{
    if (!nodeById(id)) return 0;
    geometryValues(box(id));
    return 1;
  };
  __ui.metrics=id=>{
    const node=nodeById(id);
    if (!node) return 0;
    const [x,y,w,h,sx,sy,mx,my]=box(id);
    const parent=node.parentNode?._id;
    const p=parent ? box(parent) : null;
    geometryValues([0,0,w,h,w+mx,h+my,sx,sy,parent||0,
                    p ? x-p[0]+p[4] : x,p ? y-p[1]+p[5] : y,w,h]);
    return 13;
  };
  __ui.scroll=(id,x,y,behavior,flags)=>{
    const b=box(id);
    const by=flags&4;
    __ui.scrollTo(id,flags&1?x+(by?b[4]:0):b[4],flags&2?y+(by?b[5]:0):b[5]);
  };
  __ui.scrollIntoView=(id,block,inline,behavior,only)=>{
    for (let n=nodeById(id)?.parentNode; n; n=n.parentNode) {
      const p=box(n._id);
      if (!(p[6] || p[7])) continue;
      const b=box(id);
      function delta(axis,alignment) {
        const first=b[axis]-p[axis];
        const last=first+b[axis+2]-p[axis+2];
        if ((only || alignment===3) && ((first>=0 && last<=0) || (first<=0 && last>=0))) return 0;
        if (alignment===1) return (first+last)/2;
        if (alignment===2) return last;
        if (alignment===3) return Math.abs(first)<Math.abs(last) ? first : last;
        return first;
      }
      __ui.scrollTo(n._id,p[4]+delta(0,inline),p[5]+delta(1,block));
    }
  };
  const observers=new Map();
  __ui.observer=(id,root,t,r,b,l,bits,st,sr,sb,sl)=>{
    observers.set(id,{root,margins:[t,r,b,l],scroll:[st,sr,sb,sl],bits,thresholds:[],targets:new Map()});
  };
  __ui.threshold=(id,value)=>observers.get(id).thresholds.push(value);
  __ui.observe=(id,target,kind)=>{
    if (id===undefined) return deliver(box,observers);
    if (!observers.has(id)) observers.set(id,{targets:new Map()});
    observers.get(id).targets.set(target,{kind});
  };
  __ui.unobserve=(id,target)=>{
    const targets=observers.get(id)?.targets;
    if (!target || !targets) { observers.delete(id); return; }
    targets.delete(target);
    if (!targets.size) observers.delete(id);
  };
}

function expanded(box,margin,bits) {
  const px=i=>bits&(1<<i) ? margin[i]*box[2]/100 : margin[i];
  return [box[0]-px(3),box[1]-px(0),box[2]+px(1)+px(3),box[3]+px(0)+px(2)];
}

function deliver(box,observers) {
  if (!observers.size || !__ui.observed) return;
  const values=[];
  let count=0;
  for (const [id,o] of observers) {
    for (const [target,state] of o.targets) {
      const node=nodeById(target);
      if (!node) continue;
      const [x,y,w,h]=box(target);
      if (state.kind) {
        if (state.w===w && state.h===h) continue;
        state.w=w; state.h=h;
        const scale=__ui.scale();
        values.push(2,id,target,0,0,w,h,w,h,w,h,Math.round(w*scale),Math.round(h*scale));
      } else {
        const root=expanded(o.root ? box(o.root) : [0,0,innerWidth,innerHeight],o.margins,o.bits);
        let l=x,t=y,r=x+w,b=y+h;
        const clip=a=>{
          l=Math.max(l,a[0]); t=Math.max(t,a[1]);
          r=Math.min(r,a[0]+a[2]); b=Math.min(b,a[1]+a[3]);
        };
        clip(root);
        let ancestor=node.parentNode;
        for (; ancestor && ancestor._id!==o.root; ancestor=ancestor.parentNode) {
          const a=box(ancestor._id);
          if (a[6] || a[7]) clip(expanded(a,o.scroll,o.bits>>4));
        }
        const visible=(!o.root || !!ancestor) && r>=l && b>=t;
        const ratio=!visible ? 0 : w*h>0 ? (r-l)*(b-t)/(w*h) : 1;
        if (visible===state.visible && !o.thresholds.some(v=>(state.ratio>=v)!==(ratio>=v))) continue;
        state.visible=visible; state.ratio=ratio;
        values.push(1,id,target,+visible,ratio,x,y,w,h,...(visible?[l,t,r-l,b-t]:[0,0,0,0]),...root);
      }
      count++;
    }
  }
  if (count) {
    geometryValues(values);
    __ui.observed(count);
  }
}
