// Optional offscreen engine for the Node shell. Browser contexts are offline
// and temporary. No browser dependency is loaded on the default host path.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { imageRequest } from './bridge.mjs';
const sep='\x1f';
function split(s,count) {
  const fields=[];
  let start=0;
  while (count-->0) {
    const end=s.indexOf(sep,start);
    fields.push(s.slice(start,end<0 ? s.length : end));
    start=end<0 ? s.length : end+1;
  }
  fields.push(s.slice(start));
  return fields;
}
function modifiers(mask) {
  return ['Shift','Control','Alt','Meta'].filter((_,i)=>Number(mask)&(1<<i));
}

export async function engine(event,dimensions) {
  const { chromium }=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const agent=await readFile(new URL('../../ui_webview/agent/agent.js',import.meta.url),'utf8');
  const pages=new Map(), profiles=new Map();
  let browser,chain=Promise.resolve(),nextRequest=0;
  async function close() {
    pages.clear();
    profiles.clear();
    await browser?.close();
    browser=undefined;
  }
  async function resize(s) {
    const {width,height}=dimensions(s.node);
    if (!width || !height) return;
    const old=s.page.viewportSize();
    if (width!==old.width || height!==old.height) await s.page.setViewportSize({width,height});
  }
  async function metadata(s) {
    const result=await s.page.evaluate(()=>[document.title,document.querySelector('link[rel~="icon"]')?.href??'']);
    for (const [i,key] of ['title','icon'].entries()) {
      if (s[key]!==result[i]) event(s.id,i===0?7:19,s[key]=result[i]);
    }
  }
  async function load(s,url,html,replace=false) {
    const {id,page}=s;
    event(id,3,url);
    try {
      if (html!==undefined) {
        const base=url || 'about:blank';
        if (/^https?:\/\//i.test(base)) {
          // A real document URL gives relative resources the right base.
          const parsed=new URL(base);
          parsed.hash='';
          await page.route(parsed.href,route=>route.fulfill({contentType:'text/html',body:html}),{times:1});
          await page.goto(base);
        } else {
          await page.goto('about:blank');
          await page.setContent(html);
        }
      } else {
        const scheme=new URL(url).protocol;
        if (!['http:','https:','data:','about:'].includes(scheme)) throw new Error('Unsupported address');
        await page.goto(url);
      }
      await page.evaluate(agent);
      if (s.url!==url) event(id,6,s.url=url);
      await metadata(s);
      if (!replace) {
        s.history.splice(++s.pos);
        s.history.push({url,html});
      }
      event(id,4,'1000');
      event(id,5,[1,0,url,''].join(sep));
      event(id,8,[+(s.pos>0),+(s.pos+1<s.history.length)].join(sep));
    } catch (error) {
      event(id,5,[0,1,url,error.message].join(sep));
    }
  }
  function navigate(s,url) {
    if (!s.ask) return load(s,url);
    s.pending={request:++nextRequest,url};
    event(s.id,9,[nextRequest,0,url].join(sep));
  }
  async function open(id,fields) {
    if (pages.has(id)) return 0;
    const [node,url,profile,flags]=split(fields,3);
    browser??=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/chromium'});
    let context=profiles.get(profile);
    if (!context) {
      context=await browser.newContext({offline:true,serviceWorkers:'block'});
      await context.addInitScript(agent);
      profiles.set(profile,context);
    }
    const page=await context.newPage();
    const s={page,id,node:Number(node),profile,ask:Number(flags)&2,transparent:Number(flags)&4,
      history:[],pos:-1,url:'',title:'',icon:'',shown:true};
    page.setDefaultTimeout(10000);
    page.on('console',message=>{
      const level=['debug','log','info','warning','error'].indexOf(message.type());
      event(id,16,Math.max(0,level)+sep+message.text());
    });
    page.on('popup',async popup=>{ event(id,10,popup.url()); await popup.close(); });
    page.on('crash',()=>event(id,18,'Page crashed'));
    await resize(s);
    pages.set(id,s);
    event(id,1);
    if (url) await navigate(s,url);
    return 1;
  }
  async function act(s,fields) {
    const {page,id}=s;
    const [name,args]=split(fields,1);
    const [request,tail]=split(args,1);
    const reply=(code,...parts)=>event(id,code,[request,...parts].join(sep));
    try {
      switch (name) {
        case 'navigate': return await navigate(s,args);
        case 'answer': {
          if (s.pending?.request===Number(request)) {
            const {url}=s.pending;
            s.pending=null;
            if (Number(tail)) await load(s,url);
          }
          return;
        }
        case 'loadHtml': return await load(s,request,tail);
        case 'back': case 'forward': case 'reload': case 'hardReload': {
          const index=s.pos+(name==='back'?-1:name==='forward'?1:0);
          const item=s.history[index];
          if (item) { s.pos=index; await load(s,item.url,item.html,true); }
          return;
        }
        case 'stop': await page.evaluate(()=>window.stop()); return;
        case 'focus': await page.bringToFront(); event(id,11,'1'); return;
        case 'devtools': event(id,17,'0'+sep+'OpenDevTools'); return;
        case 'zoom': await page.evaluate(factor=>{document.documentElement.style.zoom=String(factor);},Number(args)/1000); return;
        case 'mute': await page.evaluate(on=>{ for(const tag of document.querySelectorAll('audio,video')) tag.muted=on; },!!Number(args)); return;
        case 'scheme': await page.emulateMedia({colorScheme:args==='system'?null:args}); return;
        case 'snapshot': reply(13,await page.evaluate(()=>window.__silkAgent.snapshot())); return;
        case 'evaluate': {
          const value=await page.evaluate(tail);
          reply(12,1,JSON.stringify(value)??'');
          break;
        }
        case 'click': case 'fill': {
          const [ref,text]=split(tail,1);
          const place=await page.evaluate(([ref,fill])=>fill ? window.__silkAgent.focusForFill(ref) : window.__silkAgent.locate(ref),[ref,name==='fill']);
          if (!place.ok || place.covered) throw new Error(place.error || 'Element is covered');
          if (name==='fill') await page.keyboard.type(text);
          else await page.mouse.click(place.x,place.y);
          reply(15,1,'');
          break;
        }
        case 'find': {
          const [forward,newSession,text]=split(tail,2);
          const matches=await page.evaluate(needle=>{
            if (!needle) return 0;
            return document.body.innerText.toLowerCase().split(needle.toLowerCase()).length-1;
          },text);
          let index=s.index??0;
          if (Number(newSession) || s.search!==text) index=Number(forward)?0:matches-1;
          else if (matches) index=(index+(Number(forward)?1:-1)+matches)%matches;
          s.index=index; s.search=text;
          if (matches) await page.evaluate(([text,back])=>window.find(text,false,back,true),[text,!Number(forward)]);
          reply(20,matches,matches?index+1:0);
          return;
        }
        case 'stopFind':
          s.search=undefined;
          await page.evaluate(()=>getSelection().removeAllRanges());
          return;
        case 'screenshot': {
          await resize(s);
          const png=await page.screenshot({omitBackground:!!s.transparent});
          const image=imageRequest(123,png);
          if (!image.length) throw new Error('Silk could not decode the screenshot');
          event(id,14,[request,image.readUInt32LE(0),image.readUInt32LE(4)].join(sep),image.subarray(8));
          return;
        }
        case 'type': await page.keyboard.type(args); break;
        case 'key': await page.keyboard.press([...modifiers(request),tail].join('+')); break;
        case 'move': case 'scroll': case 'clickAt': {
          const parts=args.split(sep).map(Number);
          const [x,y,a,b]=parts;
          const held=modifiers(parts.at(-1));
          for (const key of held) await page.keyboard.down(key);
          try {
            if (name==='clickAt') {
              await page.mouse.click(x/1000,y/1000,{button:['left','middle','right'][a],clickCount:b});
              event(id,11,'1');
            } else {
              await page.mouse.move(x/1000,y/1000);
              if (name==='scroll') await page.mouse.wheel(a/1000,b/1000);
            }
          } finally {
            for (const key of held.reverse()) await page.keyboard.up(key);
          }
          break;
        }
      }
      await metadata(s);
    } catch (error) {
      if (name==='evaluate') reply(12,0,error.message);
      else if (name==='click' || name==='fill') reply(15,0,error.message);
      else if (['snapshot','screenshot','find'].includes(name)) reply(17,name);
      else event(id,16,'4'+sep+error.message);
    }
  }
  async function command(op,text) {
    const [key,fields]=split(text,1);
    const id=Number(key),s=pages.get(id);
    if (op===40) return open(id,fields);
    if (op===43) {
      const [cookies,cache,profile]=split(fields,2);
      const context=profiles.get(profile);
      try {
        if (context && Number(cookies)) await context.clearCookies();
        // An offline failure can replace the active document while clearing.
        // Discarded documents and opaque origins have no accessible storage.
        if (context) await Promise.all(context.pages().map(page=>page.evaluate(async ([cookies,cache])=>{
          if (cookies) { localStorage.clear(); sessionStorage.clear(); }
          if (cache && 'caches' in window) await Promise.all((await caches.keys()).map(key=>caches.delete(key)));
        },[Number(cookies),Number(cache)]).catch(()=>{})));
      } finally {
        event(0,21,key);
      }
    } else if (s && op===41) {
      pages.delete(id);
      await s.page.close();
      event(id,2);
      if (!pages.size) await close();
    } else if (s && op===44) s.shown=!!Number(fields);
    else if (s && op===42) await act(s,fields);
    return 0;
  }
  return {
    send(op,text) {
      chain=chain.then(()=>command(op,text)).catch(error=>{console.error(error);return 0;});
      return chain;
    },
    close:()=>chain.then(close),
  };
}
