// Optional Chrome comparison. Only data from the input geometry is used.
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
export function openBrowser(path,showBars=false,experimental=false) {
  const {chromium}=createRequire(import.meta.url)('playwright');
  return chromium.launch({executablePath:path||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),headless:true,
    args:experimental?['--enable-experimental-web-platform-features']:[],
    ignoreDefaultArgs:showBars?['--hide-scrollbars']:[]});
}
// Classic scrollbar metrics are platform values. Measure the actual
// browser independently of either fixture output or the native result.
export function scrollbarMetrics() {
  function read(scrollbarWidth) {
    const el=document.createElement('div');
    el.style.cssText='position:absolute;width:100px;height:100px;overflow:scroll';
    el.style.scrollbarWidth=scrollbarWidth;
    document.body.appendChild(el);
    const horizontal=el.offsetHeight-el.clientHeight,vertical=el.offsetWidth-el.clientWidth;
    const metrics={horizontal,vertical,overlay:horizontal===0&&vertical===0,
      horizontalOnTop:el.clientTop>0,verticalOnLeft:el.clientLeft>0};
    el.remove();
    return metrics;
  }
  return {auto:read('auto'),thin:read('thin')};
}
export async function readBoxes(input) {
  const nodes=[];
  const unitless=new Set(['flexGrow','flexShrink','order','aspectRatio','gridColumnStart','gridColumnEnd','gridRowStart','gridRowEnd']);
  function value(v,unit='px') {
    if (typeof v==='string') return v;
    if (typeof v==='number') return v+unit;
    if (Array.isArray(v)) return v.map(t=>value(t)).join(' ');
    if ('percent' in v) return 'calc('+(v.length||0)+'px + '+v.percent*100+'%)';
    if ('length' in v) return v.length+'px';
    if ('fr' in v) return v.fr+'fr';
    if ('names' in v) return '['+v.names.join(' ')+']';
    if ('span' in v) return 'span '+v.span+(v.name?' '+v.name:'');
    if ('line' in v) return v.line+(v.name?' '+v.name:'');
    if ('fitContent' in v) return 'fit-content('+value(v.fitContent)+')';
    if ('minmax' in v) return 'minmax('+v.minmax.map(t=>value(t)).join(',')+')';
    if ('repeat' in v) return 'repeat('+v.repeat.count+','+value(v.repeat.tracks)+')';
    return '';
  }
  document.body.replaceChildren();
  document.fonts.clear();
  // Calibrate independently of any comparison target. The DOM Range
  // checks horizontal advances and a zero-height marker locates the
  // baseline within an isolated line of text.
  for (const [index,asset] of (input.fontAssets??[]).entries()) {
    if (!asset) continue;
    const font=input.fonts[index];
    const face=new FontFace(asset.family,'url('+asset.dataUrl+')');
    document.fonts.add(await face.load());
    const sample=document.createElement('span');
    sample.style.cssText='position:absolute;white-space:pre;line-height:normal;font-kerning:none;font-variant-ligatures:none';
    sample.style.fontFamily=asset.family;
    sample.style.fontSize=font.fontSize+'px';
    // Chromium rounds the scaled advance internally. Keep the same
    // independent 256-character calibration as the monospace observer.
    sample.textContent='0'.repeat(256);
    document.body.append(sample);
    const spacing=font.fontSize/2-sample.getBoundingClientRect().width/256;
    asset.spacing=spacing+'px';
    sample.style.letterSpacing=asset.spacing;
    sample.replaceChildren();
    const text=document.createTextNode('0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz');
    const marker=document.createElement('span');
    marker.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
    sample.append(text,marker);
    const range=document.createRange();
    range.selectNodeContents(text);
    const bounds=range.getBoundingClientRect();
    const baseline=marker.getBoundingClientRect().top;
    const near=(a,b)=>Math.abs(a-b)<=0.02;
    if (!near(baseline-bounds.top,font.ascent)||!near(bounds.bottom-baseline,font.descent))
      throw new Error('Fixture font baseline mismatch for '+asset.family);
    // Measure each advance from x=0. Subranges of a long text run
    // accumulate fractional rounding when Chrome rasterizes 15360 UPEM.
    for (const char of text.data) {
      text.data=char;
      range.selectNodeContents(text);
      if (!near(range.getBoundingClientRect().width,font.fontSize/2))
        throw new Error('Fixture font advance mismatch for '+asset.family+' '+char);
    }
    sample.remove();
  }
  // Match the upstream observer's zero-font default. A missing fontKey
  // produces no ambient ascent, descent or leading on empty inlines.
  document.body.style.cssText='margin:0;display:flow-root';
  if (input.upstreamFont) {
    document.body.style.fontSize='0';
    document.body.style.lineHeight='0';
  }
  document.documentElement.style.overflow='hidden';
  let root=document.body;
  if (input.fragmentation) {
    const {kind,frames}=input.fragmentation;
    if (kind!=='column'||frames.length<2) return null;
    const {width,height,x,y}=frames[0],gap=frames[1].x-x-width;
    if (frames.some((f,i)=>f.width!==width||f.height!==height||f.y!==y||f.x!==x+i*(width+gap))) return null;
    root=document.createElement('div');
    Object.assign(root.style,{position:'absolute',left:x+'px',top:y+'px',height:height+'px',
      width:(frames.length*(width+gap)-gap)+'px',columnCount:String(frames.length),
      columnGap:gap+'px',columnFill:'auto'});
    document.body.append(root);
  }
  for (const n of input.nodes) {
    if (n.text!==undefined) {
      const text=document.createTextNode(n.text);
      nodes[n.parent].appendChild(text);
      nodes.push(text);
      continue;
    }
    // A decoded SVG lets Chromium compute the intrinsic dimensions and
    // ratio independently, including the distinction between zero and absent.
    const image=n.natural!==undefined||n.style.replaced;
    const el=document.createElement(image?'img':'div');
    if (image) {
      const natural=n.natural||{};
      const attrs=['xmlns="http://www.w3.org/2000/svg"'];
      for (const key of ['width','height']) {
        if (natural[key]===undefined) continue;
        if (!Number.isFinite(natural[key])||natural[key]<0) return null;
        attrs.push(key+'="'+natural[key]+'"');
      }
      if (natural.aspectRatio>0&&Number.isFinite(natural.aspectRatio))
        attrs.push('viewBox="0 0 '+natural.aspectRatio+' 1"');
      el.style.display='block';
      el.src='data:image/svg+xml,'+encodeURIComponent('<svg '+attrs.join(' ')+'/>');
      await el.decode();
    }
    if (n.measure && n.measure.hasLineBoxes!==false) {
      // Match the upstream observer's font-independent line boxes. An
      // empty inline still creates a line and prevents margin collapse.
      const m=n.measure;
      if (m.wrap||m.minWidth!==m.maxWidth) return null;
      el.style.fontSize='0';
      el.style.lineHeight='0';
      const first=m.firstBaseline??m.lastBaseline??m.height;
      const last=m.lastBaseline??first;
      function atomic(base) {
        const content=document.createElement('span');
        Object.assign(content.style,{display:'inline-block',verticalAlign:'baseline',
          width:m.maxWidth+'px',height:m.height+'px',fontSize:'0',lineHeight:'0'});
        const marker=document.createElement('span');
        Object.assign(marker.style,{display:'inline-block',verticalAlign:'baseline',width:'0',height:base+'px'});
        content.append(marker);
        return content;
      }
      if (first===last) el.append(atomic(first));
      else {
        // Overlay lines to expose independent first and last baselines
        // while retaining the supplied intrinsic height.
        const top=document.createElement('div');
        const bottom=document.createElement('div');
        top.style.height=bottom.style.height=m.height+'px';
        bottom.style.marginTop=-m.height+'px';
        top.append(atomic(first));
        bottom.append(atomic(last));
        el.append(top,bottom);
      }
    }
    for (const [name,v] of Object.entries(n.style)) {
      if (name==='itemTolerance' && input.upstreamFont) {
        el.style.setProperty('flow-tolerance',value(v));
        if (!el.style.getPropertyValue('flow-tolerance')) return null;
        continue;
      }
      if (name.endsWith('Safety')||name==='replaced'||name==='aspectRatioAuto') continue;
      if (name==='shapeOutside') {
        const a=v.values?.map(k=>value(k))||[];
        const box=v.box||'margin-box';
        if (v.kind==='circle') el.style.shapeOutside=`circle(${v.radiusX||a[0]} at ${a[1]} ${a[2]}) ${box}`;
        else if (v.kind==='ellipse') el.style.shapeOutside=`ellipse(${v.radiusX||a[0]} ${v.radiusY||a[1]} at ${a[2]} ${a[3]}) ${box}`;
        else if (v.kind==='polygon') {
          const points=[];
          for (let i=0;i<a.length;i+=2) points.push(a[i]+' '+a[i+1]);
          el.style.shapeOutside=`polygon(${points.join(',')}) ${box}`;
        } else if (v.kind==='box') {
          el.style.borderRadius=a.slice(0,4).join(' ')+' / '+a.slice(4).join(' ');
          el.style.shapeOutside=box;
        } else if (v.kind==='inset') {
          el.style.shapeOutside=`inset(${a.slice(0,4).join(' ')} round ${a.slice(4,8).join(' ')} / ${a.slice(8).join(' ')}) ${box}`;
        } else return null;
        if (!el.style.shapeOutside) return null;
        continue;
      }
      if (name==='lineHeight' && n.style.fontKey) continue;
      if (name==='fontKey') {
        const font=input.fonts?.[v-1],asset=input.fontAssets?.[v-1];
        if (!font || (!asset && font.fontSize)) return null;
        if (asset) {
          el.style.fontFamily=asset.family;
          el.style.letterSpacing=asset.spacing;
        }
        el.style.fontSize=font.fontSize+'px';
        el.style.fontSynthesis='none';
        el.style.fontKerning='none';
        el.style.fontVariantLigatures='none';
        const height=n.style.lineHeight??'normal';
        el.style.lineHeight=(height==='normal'?font.ascent+font.descent+font.lineGap:
          typeof height==='number'?height*font.fontSize:height.length)+'px';
        continue;
      }
      if (name==='aspectRatio') {
        el.style.aspectRatio=v>0?(n.style.aspectRatioAuto?'auto ':'')+v:'auto';
        continue;
      }
      if (name==='gridTemplateAreas') {
        el.style.gridTemplateAreas=v.map(row=>'"'+row.join(' ')+'"').join(' ');
        if (!el.style.gridTemplateAreas) return null;
        continue;
      }
      if (['inset','border','padding','margin'].includes(name)&&typeof v==='object'&&
          !Array.isArray(v)&&!('length' in v)&&!('percent' in v)) {
        for (const [edge,k] of Object.entries(v)) {
          const key=name==='inset'?edge:name+edge[0].toUpperCase()+edge.slice(1);
          el.style[key]=value(k)+(name==='border'?' solid':'');
          if (!el.style[key]) return null;
        }
        continue;
      }
      const key=name.replace(/^inset([A-Z])/,(_,c)=>c.toLowerCase());
      const safety=n.style[name+'Safety'];
      const prefix=safety&&safety!=='default'?safety+' ':'';
      el.style[key]=prefix+value(v,unitless.has(name)?'':'px')+(name.startsWith('border')?' solid':'');
      if (!el.style[key]) return null;
    }
    // The root enters its own formatting context in native layout. A
    // nested div needs flow-root to contain floats in the same way.
    if (!image && n.parent===null && ['block','flow','block flow','flow block'].includes(n.style.display??'block')) {
      el.style.display='flow-root';
    }
    (n.parent===null?root:nodes[n.parent]).appendChild(el);
    nodes.push(el);
  }
  for (const [i,n] of input.nodes.entries()) {
    if (n.scrollOffset) nodes[i].scrollTo(n.scrollOffset.x,n.scrollOffset.y);
  }
  window.scrollTo(input.viewportScrollOffset?.x||0,input.viewportScrollOffset?.y||0);
  if (input.fragmentation) {
    return nodes.map(el=>({rects:Array.from(el.getClientRects(),({x,y,width,height})=>({x,y,width,height}))}));
  }
  return nodes.map((el,i)=>{
    let p=input.nodes[i].parent;
    while (p!==null&&input.nodes[p].style.display==='contents') p=input.nodes[p].parent;
    const parent=nodes[p]?.getBoundingClientRect();
    if (el.nodeType===Node.TEXT_NODE) {
      const range=document.createRange();
      range.selectNodeContents(el);
      const r=range.getBoundingClientRect();
      if (!range.getClientRects().length) return {x:0,y:0,width:0,height:0};
      return {x:r.x-parent.x,y:r.y-parent.y,width:r.width,height:r.height};
    }
    const r=el.getBoundingClientRect();
    const s=getComputedStyle(el);
    const size=k=>Number.parseFloat(s[k])||0;
    if (!el.getClientRects().length) return {x:0,y:0,width:0,height:0};
    const borderX=size('borderLeftWidth')+size('borderRightWidth');
    const borderY=size('borderTopWidth')+size('borderBottomWidth');
    // Keep fractional box dimensions while excluding the reserved gutter.
    const gx=input.scrollbars?Math.max(0,el.offsetWidth-el.clientWidth-borderX):0;
    const gy=input.scrollbars?Math.max(0,el.offsetHeight-el.clientHeight-borderY):0;
    return {x:r.x-(parent?.x||0),y:r.y-(parent?.y||0),width:r.width,height:r.height,
      contentWidth:r.width-size('paddingLeft')-size('paddingRight')-borderX-gx,
      contentHeight:r.height-size('paddingTop')-size('paddingBottom')-borderY-gy};
  });
}
