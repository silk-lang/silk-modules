// Optional Chrome comparison. Only data from the input geometry is used.
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
export function openBrowser(path) {
  const {chromium}=createRequire(import.meta.url)('playwright');
  return chromium.launch({executablePath:path||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),headless:true});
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
    if ('span' in v) return 'span '+v.span;
    if ('minmax' in v) return 'minmax('+v.minmax.map(t=>value(t)).join(',')+')';
    if ('repeat' in v) return 'repeat('+v.repeat.count+','+value(v.repeat.tracks)+')';
    return '';
  }
  document.body.replaceChildren();
  document.body.style.cssText='margin:0;display:flow-root';
  document.documentElement.style.overflow='hidden';
  for (const n of input.nodes) {
    if (n.measure||n.natural||n.text!==undefined) return null;
    const el=document.createElement('div');
    for (const [name,v] of Object.entries(n.style)) {
      if (name.endsWith('Safety')) continue;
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
    const parent=nodes[input.nodes[i].parent]?.getBoundingClientRect();
    const r=el.getBoundingClientRect();
    const s=getComputedStyle(el);
    const size=k=>Number.parseFloat(s[k])||0;
    if (!el.getClientRects().length) return {x:0,y:0,width:0,height:0};
    return {x:r.x-(parent?.x||0),y:r.y-(parent?.y||0),width:r.width,height:r.height,
      contentWidth:r.width-size('paddingLeft')-size('paddingRight')-size('borderLeftWidth')-size('borderRightWidth'),
      contentHeight:r.height-size('paddingTop')-size('paddingBottom')-size('borderTopWidth')-size('borderBottomWidth')};
  });
}
