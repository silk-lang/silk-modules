// Port of ui-js-bench-computed. Keep both columns visible and vary the
// written heights so repeated samples actually invalidate layout.
import { CSSStyleSheet, IntersectionObserver, createBox, createText, elementFromPoint, mount } from '@silkui/core';
globalThis.elementFromPoint = elementFromPoint;
globalThis.IntersectionObserver = IntersectionObserver;
const root = createBox({ width:'400px',fontSize: '10px', color: 'rgb(0, 0, 255)' });
const sheet = new CSSStyleSheet();
sheet.replaceSync(`.row { padding: 4px 1em;
  margin: 2px; border: 1px solid red; display: flex; cursor: pointer }
  .row:nth-child(odd) { opacity: 0.5 }`);
root.adoptedStyleSheets.push(sheet);
const rows = [];
for (let i=0;i<1000;i++) {
  const row = createBox({height:'12px'});
  row.className='row';
  row.appendChild(createText('row '+i));
  root.appendChild(row);
  rows.push(row);
}
const list = createBox({width:'400px',height:'600px',overflow:'auto'});
const items=[];
for (let i=0;i<1000;i++) {
  const item=createBox({height:'20px',flexShrink:0});
  items.push(item);
  list.appendChild(item);
}
// Explicit flex layout keeps both columns in the viewport. A block with
// flexDirection alone puts the scroll test below all 1,000 styled rows.
const page = createBox({ display:'flex',flexDirection:'row' });
page.appendChild(root);
page.appendChild(list);
mount(page);
globalThis.first = getComputedStyle(rows[0]);
globalThis.sink = 0;
let phase = 0;
const loops = [
  ["empty loop (subtracted from the rest)", count => { for (let i = 0; i < count; i++) sink += i; }],
  ["__ui.now(), a native call that does nothing", count => { for (let i = 0; i < count; i++) sink += __ui.now(); }],
  ["__ui.computed(id, 'opacity'), the native read alone", count => { for (let i = 0; i < count; i++) sink += __ui.computed(rows[0].nodeId, 'opacity').length; }],
  ["style.opacity, one node (typed value)", count => { for (let i = 0; i < count; i++) sink += first.opacity.length; }],
  ["style.cursor, one node (cascaded value)", count => { for (let i = 0; i < count; i++) sink += first.cursor.length; }],
  ["style.width, one node (used value)", count => { for (let i = 0; i < count; i++) sink += first.width.length; }],
  ["getPropertyValue('padding-left'), one node", count => { for (let i = 0; i < count; i++) sink += first.getPropertyValue('padding-left').length; }],
  ["getComputedStyle(row).paddingLeft, 1,000 nodes", count => { for (let i = 0; i < count; i++) sink += getComputedStyle(rows[i]).paddingLeft.length; }],
  ["getComputedStyle(row).color, 1,000 nodes (inherited)", count => { for (let i = 0; i < count; i++) sink += getComputedStyle(rows[i]).color.length; }],
  ["write height then read it, 1,000 times (a layout per read)", count => { for (let i = 0; i < count; i++) { rows[i].style.set({ height: (10 + (phase+i) % 7) + 'px' }); sink += first.height.length; } }],
  ["getBoundingClientRect(), one node, nothing pending", count => { for (let i = 0; i < count; i++) sink += rows[5].getBoundingClientRect().width; }],
  ["getBoundingClientRect(), 1,000 nodes", count => { for (let i = 0; i < count; i++) sink += rows[i].getBoundingClientRect().top; }],
  ["offsetWidth, one node", count => { for (let i = 0; i < count; i++) sink += rows[5].offsetWidth; }],
  ["write height then getBoundingClientRect(), 1,000 times (a layout per read)", count => { for (let i = 0; i < count; i++) { rows[i].style.set({ height: (10 + (phase+i) % 7) + 'px' }); sink += rows[0].getBoundingClientRect().height; } }],
  ["elementFromPoint(x, y)", count => { for (let i = 0; i < count; i++) sink += elementFromPoint(20, i % 500) ? 1 : 0; }],
  ["scrollIntoView() in a 1,000-item list", count => { for (let i = 0; i < count; i++) items[(i * 37) % 1000].scrollIntoView({ block: 'nearest' }); }],
];
const {quick,frame} = __bench;
const reads=quick ? 5 : 1000;
const repeats=quick ? 1 : 7;
const frames=quick ? 3 : 300;
function scrolling(observed) {
  let entries=0;
  if (observed) {
    const io = new IntersectionObserver(records=>entries+=records.length,{threshold:[0,0.5,1]});
    for (const item of items) io.observe(item);
  }
  let layout=0, observe=0;
  for (let i=0;i<frames;i++) {
    list.scrollTop=(list.scrollTop+7)%19000;
    const start=performance.now();
    frame();
    const framed=performance.now();
    __ui.observe?.();
    layout+=framed-start;
    observe+=performance.now()-framed;
  }
  console.error('scrolling 1,000 items, '+(observed?'observed':'not observed')+
    ': frame '+(layout/frames).toFixed(3)+' ms, observers '+(observe/frames).toFixed(3)+' ms per frame');
  if (observed) {
    if (entries<=1000 || !list.scrollTop) throw new Error('Missing scroll or observation');
    console.error('entries delivered over '+frames+' frames: '+entries);
  }
}
__bench.measure=async()=>{
  if (first.opacity!=='0.5' || getComputedStyle(rows[1]).opacity!=='1' || first.paddingLeft!=='10px' ||
    getComputedStyle(rows[998]).opacity!=='0.5' || getComputedStyle(rows[999]).opacity!=='1' ||
    first.cursor!=='pointer' || first.color!=='rgb(0, 0, 255)') {
    throw new Error('Invalid scoped cascade '+[first.opacity,getComputedStyle(rows[1]).opacity,first.paddingLeft,first.cursor,first.color]);
  }
  if (list.getBoundingClientRect().top!==0 || list.clientWidth!==400 || list.scrollHeight!==20000)
    throw new Error('Invalid scrolling geometry '+[list.getBoundingClientRect().top,list.clientWidth,list.scrollHeight]);
  if (first.width!=='374px' || first.height!=='12px') throw new Error('Invalid computed sizes '+first.width+' '+first.height);
  let empty=0;
  for (const [i,[name,loop]] of loops.entries()) {
    const times=[];
    for (let run=0;run<repeats;run++) {
      const start=performance.now();
      phase++;
      loop(reads);
      times.push(performance.now()-start);
      frame();
    }
    times.sort((a,b)=>a-b);
    const ms=times[Math.floor(repeats/2)];
    const us=(ms-empty)*1000/reads;
    if (i===0) empty=ms;
    console.error(name+': '+us.toFixed(2)+' us per read ('+ms.toFixed(2)+' ms for the loop)');
  }
  if (!Number.isFinite(sink)) throw new Error('Invalid benchmark output');
  scrolling(false);
  scrolling(true);
};
