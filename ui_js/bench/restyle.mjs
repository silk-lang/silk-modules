// Port of silk-ui/modules/tree/tools/restyle-bench. Nodes and layouts use
// the production bridge. Only the measurements and verification are custom.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createBox,createText,mount } from '@silkui/core';
const {frame,hover,snapshot,args,quick}=__bench;
const kinds=['type','sidebar','panel','menu','scroll','hover','mount'];
let runs=quick?2:41,selected;
let fixtures=fileURLToPath(new URL('../../../modules/silk-ui/modules/tree/tools/restyle-bench/fixtures/',import.meta.url));
for (let i=0;i<args.length;i++) {
  if (args[i]==='--runs') runs=Number(args[++i]);
  else if (args[i]==='--case') selected=args[++i];
  else if (args[i]==='--fixtures') fixtures=args[++i];
  else throw Error('unexpected argument '+args[i]);
}
if (!Number.isInteger(runs)||runs<1 || selected && !kinds.includes(selected)) throw Error('invalid runs or case');

const page=readFileSync(join(fixtures,'t3-page.tree'),'utf8').trimEnd().split('\n');
const css=readFileSync(join(fixtures,'t3.css'),'utf8');
__ui.styleSheet(1,1,__ui.compileStyleSheet(css));

function build() {
  const ancestors=[];
  const t={rows:[],menus:[]};
  for (const line of page) {
    const [kind,level,tag,...fields]=line.split('\t');
    const depth=Number(level);
    const parent=ancestors[depth-1];
    if (kind==='T') {
      const text=createText([tag,...fields].join('\t'));
      parent.appendChild(text);
      if (parent===t.editor) t.editorText??=text;
      continue;
    }
    const node=createBox();
    node.localName=tag;
    if (depth===0) t.top=node;
    else parent.appendChild(node);
    ancestors[depth]=node;
    for (const pair of fields.join('\t').split('\x1f')) {
      const i=pair.indexOf('=');
      if (i<0) continue;
      const name=pair.slice(0,i), value=pair.slice(i+1);
      node.setAttribute(name,value);
      if (name==='class' && value.includes('ProseMirror')) t.editor??=node;
      if (name==='data-slot' && value==='sidebar-wrapper') t.sidebar=node;
      if (name==='data-slot' && value==='scroll-area-viewport') t.scroller??=node;
      if (name==='data-thread-item') t.rows.push(node);
      if (name==='aria-haspopup') t.menus.push(node);
    }
  }
  if (!t.editor || !t.sidebar || t.rows.length<2 || !t.menus.length) throw Error('missing fixture targets');
  if (!t.editorText) t.editor.appendChild(t.editorText=createText(''));
  return t;
}
const t=build();
mount(t.top);
let typed='',mounted;
function mutate(kind,n) {
  const {rows,sidebar,editor,editorText,menus}=t, even=n%2===0;
  if (kind==='type') editorText.data=typed+=n%5===4?' ':'a';
  if (kind==='sidebar') {
    rows[(n+rows.length-1)%rows.length].setAttribute('data-active','false');
    rows[n%rows.length].setAttribute('data-active','true');
  }
  if (kind==='panel') sidebar.setAttribute('data-sidebar-state',even?'collapsed':'expanded');
  if (kind==='menu') {
    menus[0].setAttribute('aria-expanded',String(even));
    menus[0].toggleAttribute('data-popup-open',even);
  }
  if (kind==='scroll') {
    const style=(t.scroller||sidebar).style;
    style.setProperty('--scroll-area-overflow-y-start',even?'24px':'48px');
    style.setProperty('--scroll-area-overflow-y-end',even?'300px':'276px');
  }
  if (kind==='hover') hover((n%4===3?editor:rows[n%rows.length]).nodeId);
  if (kind==='mount') {
    mounted?.destroy();
    mounted=build().top;
    t.top.appendChild(mounted);
  }
}
function median(numbers) { return numbers.sort((a,b)=>a-b)[Math.floor(numbers.length/2)]; }
__bench.measure=first=>{
  console.error('page',page.length,'nodes, editor',t.editor.nodeId,'rows',t.rows.length,'menus',t.menus.length,
    'first frame',first.apply+first.frame,'ms');
  for (const kind of kinds) {
    if (selected && kind!==selected) continue;
    const spent=[],native=[];
    let total=0;
    for (let n=0;n<runs;n++) {
      const start=process.hrtime.bigint();
      mutate(kind,n);
      const a=frame(),b=frame(),c=frame();
      const elapsed=Number(process.hrtime.bigint()-start);
      spent.push(elapsed);
      total+=elapsed;
      native.push(a.apply+a.frame+b.apply+b.frame+c.apply+c.frame);
    }
    const actual=snapshot(false);
    const expected=snapshot(true);
    if (!actual.equals(expected)) throw Error(kind+': incremental and full restyle differ');
    const hash=createHash('sha256').update(actual).digest('hex').slice(0,16);
    console.error(kind,'operations',runs,'median',median(spent)/1e6,'ms','layout and apply',median(native),'ms','checksum',hash);
    if (selected) console.error('compute_ns',total);
  }
};
