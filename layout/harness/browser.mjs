// Optional Chrome comparison. Only data from the input geometry is used.
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
export function openBrowser(path,showBars=false) {
  const {chromium}=createRequire(import.meta.url)('playwright');
  return chromium.launch({executablePath:path||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),headless:true,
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
export function readBoxes(input) {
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
    if ('minmax' in v) return 'minmax('+v.minmax.map(t=>value(t)).join(',')+')';
    if ('repeat' in v) return 'repeat('+v.repeat.count+','+value(v.repeat.tracks)+')';
    return '';
  }
  document.body.replaceChildren();
  document.body.style.cssText='margin:0;display:flow-root';
  document.documentElement.style.overflow='hidden';
  for (const n of input.nodes) {
    if (n.natural||n.text!==undefined) return null;
    const el=document.createElement('div');
    if (n.measure) {
      // An unbreakable fixed-size leaf has the same min/max intrinsic
      // contributions as a single block of the requested size.
      const m=n.measure;
      if (m.wrap||m.minWidth!==m.maxWidth||m.firstBaseline!==undefined||m.lastBaseline!==undefined) return null;
      const child=document.createElement('div');
      child.style.width=m.maxWidth+'px';
      child.style.height=m.height+'px';
      el.appendChild(child);
    }
    for (const [name,v] of Object.entries(n.style)) {
      if (name.endsWith('Safety')) continue;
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
    (n.parent===null?document.body:nodes[n.parent]).appendChild(el);
    nodes.push(el);
  }
  for (const [i,n] of input.nodes.entries()) {
    if (n.scrollOffset) nodes[i].scrollTo(n.scrollOffset.x,n.scrollOffset.y);
  }
  window.scrollTo(input.viewportScrollOffset?.x||0,input.viewportScrollOffset?.y||0);
  return nodes.map((el,i)=>{
    let p=input.nodes[i].parent;
    while (p!==null&&input.nodes[p].style.display==='contents') p=input.nodes[p].parent;
    const parent=nodes[p]?.getBoundingClientRect();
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
