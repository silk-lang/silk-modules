#!/usr/bin/env node
// Differential checks for the native schema-4 CLI. Keep this runner outside
// the measured process so timing samples come from Vel layout itself.
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
const option=(flag,fallback)=>args.includes(flag)?args[args.indexOf(flag)+1]:fallback;
const cli=resolve(option('--cli',join(here,'.vel-cache/out/css-layout-test-harness')));
const root=resolve(option('--fixtures',join(here,'../../../modules/lib/css/modules/layout/tests/fixtures')));
const only=option('--only','');
const json=option('--json',null);
const iterations=Number(option('--iterations',option('--runs',20)));
const viewport={width:800,height:600};
const node=(parent,style={})=>({parent,style});
const doc=(...nodes)=>({viewport,nodes});
function invoke(input,optional=false) {
  const p=spawnSync(cli,[],{input:JSON.stringify(input),encoding:'utf8',maxBuffer:256*1024*1024});
  if (p.error) throw p.error;
  if (optional && p.status===2) return null;
  assert.equal(p.status,0,p.signal||p.stderr);
  const result=JSON.parse(p.stdout);
  assert.equal(result.schemaVersion,4);
  return {result,stats:p.stderr.trim()?JSON.parse(p.stderr):undefined};
}
function smoke() {
  const basic=invoke(doc(node(null))).result;
  assert.equal(basic.boxes[basic.sources[0].firstBox].source,0);
  assert.equal(basic.fragments.length,1);
  assert.equal(basic.sources[0].rects.length,1);
  assert.equal(basic.sources[0].hasFirstBaseline,false);
  const page=doc(node(null,{display:'flex',width:320,height:90,columnGap:20}),
    node(0,{width:80}),node(0,{flexGrow:1}));
  assert.deepEqual(invoke(page).result.sources.map(r=>[r.x,r.width]),[[0,320],[0,80],[100,220]]);
  const grid=doc(node(null,{display:'grid',width:300,gridTemplateColumns:[100,{fr:1}]}),
    node(0,{height:12}),node(0,{height:14}));
  assert.deepEqual(invoke(grid).result.sources.map(r=>[r.x,r.width]),[[0,300],[0,100],[100,200]]);
  // Absolute descendants contribute to their containing block, even when
  // an intermediate DOM parent clips. Fixed descendants remain in the viewport.
  const absolute=doc(node(null,{position:'relative',width:100,height:100}),
    node(0,{width:50,height:50,overflow:'hidden'}),
    node(1,{position:'absolute',insetLeft:250,insetTop:180,width:20,height:20}),
    node(1,{position:'fixed',insetLeft:700,insetTop:400,width:20,height:20}));
  const overflow=invoke(absolute).result.sources;
  assert.deepEqual(overflow.map(s=>s.scrollableOverflowWidth),[270,50,20,20]);
  const scrollGrid=doc({...node(null,{display:'grid',width:50,height:20,overflow:'auto',
    gridTemplateColumns:[120],gridTemplateRows:[20]}),scrollOffset:{x:100,y:0}},
    node(0,{width:10,height:10}));
  const scrolled=invoke(scrollGrid).result;
  assert.equal(scrolled.sources[0].scrollableOverflowWidth,120);
  assert.equal(scrolled.sources[1].x,-70);
  assert.deepEqual(scrolled.boxes[0].scrollOffset,{x:70,y:0});
  const scrollbars={auto:{horizontal:12,vertical:15},thin:{horizontal:6,vertical:8}};
  const classical={scrollbars,...doc(node(null,{width:100,height:100,overflow:'auto'}),node(0,{width:95,height:110}))};
  const gutter=invoke(classical).result.sources[0];
  assert.deepEqual([gutter.contentWidth,gutter.contentHeight,gutter.horizontalScrollbar,gutter.verticalScrollbar],
    [85,88,true,true]);
  const shrink={set:[{node:1,style:{width:80,height:90}}]};
  for (const retain of ['copy','fresh','in-place']) {
    const reset=invoke({...classical,updates:{retain,iterations:1,cycle:[shrink]}}).result.sources[0];
    assert.deepEqual([reset.contentWidth,reset.contentHeight,reset.horizontalScrollbar,reset.verticalScrollbar],
      [100,100,false,false]);
  }
  const inline=doc(node(null,{width:90}),
    node(0,{display:'inline-block',width:40,height:10}),
    node(0,{display:'inline-block',width:40,height:20}),
    node(0,{display:'inline-block',width:40,height:12}));
  assert.deepEqual(invoke(inline).result.sources.map(r=>[r.x,r.y,r.height]),
    [[0,0,32],[0,10,10],[40,0,20],[0,20,12]]);
  const flexStatic=doc(node(null,{position:'relative',width:200,height:200}),
    node(0,{display:'flex',width:100,height:20,marginTop:50}),
    node(1,{position:'absolute',width:10,height:40,alignSelf:'center',alignSelfSafety:'safe'}));
  assert.equal(invoke(flexStatic).result.sources[2].rects[0].y,40);
  const vertical=doc(node(null,{display:'grid',width:140,height:120,writingMode:'vertical-rl',
    gridTemplateColumns:[50,50],gridTemplateRows:[60,60],gap:10,paddingTop:7}),
    node(0,{gridColumnStart:2,gridRowStart:2}));
  assert.deepEqual(invoke(vertical).result.sources.map(n=>[n.x,n.y,n.width,n.height]),
    [[0,0,140,127],[10,67,60,50]]);
  const upright=doc(node(null,{width:50,height:100,writingMode:'vertical-lr'}),
    node(0,{display:'inline-block',width:10,height:20,verticalAlign:5}),
    node(0,{display:'inline-block',width:4,height:20}));
  assert.deepEqual(invoke(upright).result.sources.map(n=>[n.x,n.y]),[[0,0],[2,0],[0,20]]);
  const aligned=doc(node(null,{width:100}),node(0,{display:'inline-block',width:10,height:10,verticalAlign:'bottom'}),
    node(0,{display:'inline-block',width:10,height:20}),node(0,{display:'inline-block',width:10,height:12,verticalAlign:'top'}));
  assert.deepEqual(invoke(aligned).result.sources.map(n=>n.y),[0,10,0,0]);
  const items=doc(node(null,{display:'grid',width:80}),
    node(0,{display:'inline',float:'right',height:10}),node(0,{visibility:'collapse',height:12}),node(0,{clear:'both',height:8}));
  assert.deepEqual(invoke(items).result.sources.map(n=>[n.width,n.y,n.height]),[[80,0,30],[80,0,10],[80,10,12],[80,22,8]]);
  assert.equal(invoke(doc(node(null),node(0,{float:'right'})),true),null);
  const named=doc(node(null,{display:'grid',width:60,gridTemplateColumns:[{names:['left']},20,40],
    gridTemplateRows:[15],gridTemplateAreas:[['first','body']]}),node(0,{gridColumnStart:'body',gridColumnEnd:'body'}));
  assert.equal(invoke(named).result.sources[1].x,20);
  const rename={set:[{node:0,style:{...named.nodes[0].style,gridTemplateAreas:[['body','first']]}}]};
  for (const retain of ['copy','fresh','in-place']) {
    const moved=invoke({...named,updates:{retain,iterations:1,cycle:[rename]}}).result.sources[1];
    assert.deepEqual([moved.x,moved.width],[0,20]);
  }
  const promoted=doc(node(null,{display:'flex',width:100}),node(0,{display:'contents',padding:30}),
    node(1,{width:20,height:10}),node(1,{display:'none'}),node(0,{width:15,height:20}));
  const boxes=invoke(promoted).result;
  assert.deepEqual(boxes.sources.map(n=>n.firstBox),[0,null,1,null,2]);
  assert.deepEqual(boxes.boxes.map(n=>[n.parent,n.previousSibling,n.nextSibling]),
    [[null,null,null],[0,null,2],[0,1,null]]);
  const toggle=[{set:[{node:1,style:{display:'block'}}]},{set:[{node:1,style:promoted.nodes[1].style}]}];
  for (const retain of ['copy','fresh','in-place'])
    assert.deepEqual(invoke({...promoted,updates:{retain,iterations:2,cycle:toggle}}).result,boxes);
  const measuredLines=invoke(doc(node(null,{width:100}),
    node(0,{float:'left',width:64,height:18}),
    {parent:0,style:{padding:4},measure:{minWidth:45,maxWidth:45,height:9,firstBaseline:7}})).result;
  assert.equal(measuredLines.sources[2].firstBaseline,25);
  assert.equal(measuredLines.sources[2].height,31);
  const stretchedImage=invoke(doc(node(null,{width:200}),node(0,{float:'left',width:40,height:20}),
    node(0,{replaced:true,justifySelf:'stretch'}))).result;
  assert.deepEqual(stretchedImage.sources[2].rects,[{x:40,y:0,width:160,height:150}]);
  const interrupted=invoke(doc(node(null,{width:120}),node(0,{display:'inline'}),
    node(1,{display:'inline-block',width:17,height:9}),node(1,{width:44,height:20}),
    node(1,{display:'inline-block',width:27,height:11}))).result;
  assert.deepEqual(interrupted.sources[1].rects,[{x:0,y:9,width:17,height:0},
    {x:0,y:9,width:120,height:20},{x:0,y:40,width:27,height:0}]);
  const clones=invoke(doc(node(null,{width:70}),node(0,{display:'inline',padding:2,border:1,boxDecorationBreak:'clone'}),
    node(1,{display:'inline-block',width:33,height:9}),node(1,{display:'inline-block',width:33,height:9}))).result;
  assert.deepEqual(clones.sources[1].rects,[{x:0,y:6,width:39,height:6},{x:0,y:15,width:39,height:6}]);
  const columns={kind:'column',frames:[{x:0,y:0,width:100,height:40}],repeatStep:{x:100,y:0}};
  const inherited=invoke(doc(node(null,{display:'grid',gridTemplateColumns:[30,40,50],
      gridTemplateRows:[16],columnGap:4}),
    node(0,{display:'grid',gridTemplateColumns:{subgrid:[{names:['first']},
      {repeat:{count:'auto-fill',tracks:[{names:['inner']}]}},{names:['last']}]},
      gridColumnStart:1,gridColumnEnd:4,gridTemplateRows:'subgrid'}),
    node(1,{gridColumnStart:{line:2,name:'inner'},gridColumnEnd:'last'}))).result;
  assert.deepEqual(inherited.sources[2].rects,[{x:78,y:0,width:50,height:16}]);
  const alignedMeasure=invoke(doc(node(null,{width:100,justifyItems:'center'}),
    {parent:0,style:{width:20,height:50,alignContent:'center'},
      measure:{minWidth:20,maxWidth:60,height:10,firstBaseline:8,wrap:true}})).result.sources[1];
  assert.equal(alignedMeasure.x,40);
  assert.equal(alignedMeasure.measurementOffsetY,10);
  assert.equal(alignedMeasure.firstBaseline,18);
  assert.equal(alignedMeasure.lastBaseline,38);
  const perpendicularGrid=invoke(doc(node(null,{display:'grid',gridTemplateColumns:[100],gridTemplateRows:[90]}),
    node(0,{writingMode:'vertical-rl',direction:'rtl',width:20,height:30,
      justifySelf:'self-start',alignSelf:'self-start'}))).result;
  assert.deepEqual(perpendicularGrid.sources[1].rects,[{x:80,y:60,width:20,height:30}]);
  const verticalItems=invoke(doc(node(null,{width:100,maxHeight:45}),
    node(0,{writingMode:'vertical-rl',width:30}),
    ...Array.from({length:3},()=>node(1,{display:'inline-block',width:10,height:20})))).result;
  assert.deepEqual(verticalItems.sources[4].rects,[{x:10,y:0,width:10,height:20}]);
  const gridPages=invoke({fragmentation:columns,...doc(node(null,{display:'grid',
    gridTemplateColumns:[100],gridTemplateRows:[10,20],rowGap:5}),node(0),node(0,{breakBefore:'column'}))}).result;
  assert.deepEqual(gridPages.sources[2].rects,[{x:100,y:0,width:100,height:20}]);
  const nestedPages={kind:'column',contexts:['page'],
    frames:[{x:0,y:0,width:40,height:30},{x:50,y:0,width:40,height:30},{x:0,y:100,width:60,height:40}],
    ancestors:[0,0,1].map(index=>[{index,x:0,y:index*100,width:index?140:100,height:index?40:30}])};
  const fixed=invoke({fragmentation:nestedPages,...doc(node(null),node(0,{height:10}),
    node(0,{breakBefore:'page',height:20}),
    node(0,{position:'fixed',width:{percent:0.5},height:7,insetLeft:0,insetTop:1}),
    node(3,{position:'absolute',insetLeft:2,insetTop:1,width:3,height:5}))}).result;
  assert.deepEqual(fixed.sources[2].rects,[{x:0,y:100,width:60,height:20}]);
  assert.deepEqual(fixed.sources[3].rects,[
    {x:0,y:1,width:50,height:7},{x:0,y:101,width:70,height:7}]);
  assert.deepEqual(fixed.fragments.at(-1).location,{x:2,y:1});
  const nestedFlex=invoke({fragmentation:columns,...doc(node(null),node(0,{height:10}),
    node(0,{display:'flex'}),node(2,{breakBefore:'column',width:30,height:20}),
    node(2,{width:40,height:20,breakAfter:'column'}),node(0,{height:10}))}).result;
  assert.deepEqual(nestedFlex.sources[4].rects,[{x:130,y:0,width:40,height:20}]);
  assert.deepEqual(nestedFlex.sources[5].rects,[{x:200,y:0,width:100,height:10}]);
  const overflowFlex=invoke({fragmentation:columns,...doc(node(null),node(0,{display:'flex'}),
    node(1,{width:40,height:20}),node(2,{height:55}),node(0,{height:5}))}).result;
  assert.deepEqual(overflowFlex.sources[2].rects,[
    {x:0,y:0,width:40,height:20},{x:100,y:0,width:40,height:0}]);
  assert.deepEqual(overflowFlex.sources[4].rects,[{x:0,y:20,width:100,height:5}]);
  const floatBands=invoke({fragmentation:columns,...doc(node(null),node(0,{height:5}),
    node(0,{float:'right',width:42,height:55}),node(0,{display:'flow-root',width:70,height:32}))}).result;
  assert.deepEqual(floatBands.sources[2].rects,[
    {x:58,y:5,width:42,height:35},{x:158,y:0,width:42,height:20}]);
  assert.deepEqual(floatBands.sources[3].rects,[
    {x:100,y:20,width:70,height:20},{x:200,y:0,width:70,height:12}]);
  const independent=invoke({fragmentation:columns,...doc(node(null),node(0,{height:10}),
    node(0,{float:'left',width:20}),node(2,{height:12}),node(2,{breakBefore:'column',height:8}),
    node(0,{height:15}))}).result;
  assert.deepEqual(independent.sources[4].rects,[{x:100,y:0,width:20,height:8}]);
  assert.deepEqual(independent.sources[5].rects,[{x:0,y:10,width:100,height:15}]);
  const continued=invoke({fragmentation:columns,...doc(node(null,{width:100}),
    node(0,{height:70,marginTop:5,marginBreak:'keep',boxDecorationBreak:'clone'}))}).result;
  assert.deepEqual(continued.sources[1].rects,[
    {x:0,y:5,width:100,height:35},{x:100,y:5,width:100,height:35}]);
  assert.deepEqual(continued.boxes.map(b=>[b.firstFragment,b.lastFragment]),[[0,1],[2,3]]);
  assert.deepEqual(continued.fragments.map(f=>[f.fragmentainer,f.previousForBox,f.nextForBox]),
    [[0,null,1],[1,0,null],[0,null,3],[1,2,null]]);
  const fonts=[{fontSize:10,ascent:8,descent:2,lineGap:0}];
  const story={kind:'column',frames:[{x:0,y:0,width:10,height:35},{x:30,y:0,width:10,height:35}]};
  const widow=invoke({fragmentation:story,fonts,...doc(node(null,{fontKey:1}),{parent:0,text:'aa bb cc dd'})}).result;
  assert.deepEqual(widow.sources[1].rects.map(r=>[r.x,r.y]),[[0,0],[0,10],[30,0],[30,10]]);
  const inFlow=invoke({fragmentation:columns,fonts,...doc(node(null,{fontKey:1}),node(0,{display:'inline'}),
    {parent:1,text:'aa'},node(1,{float:'left',width:10,height:50,breakAfter:'column'}),
    {parent:1,text:'bb'})}).result;
  assert.deepEqual(inFlow.sources[2].rects,[{x:10,y:0,width:10,height:10}]);
  assert.deepEqual(inFlow.sources[4].rects,[{x:110,y:0,width:10,height:10}]);
  const reversed=invoke({fragmentation:{kind:'page',writingMode:'vertical-rl',
    frames:[{x:0,y:0,width:50,height:30},{x:80,y:0,width:50,height:30}]},
    ...doc(node(null,{display:'grid',writingMode:'vertical-lr',gridTemplateColumns:[30],gridTemplateRows:[12,18]}),
    node(0,{writingMode:'vertical-rl',gridRowStart:1,breakBefore:'page'}),
    node(0,{writingMode:'vertical-rl',gridRowStart:2}))}).result;
  assert.deepEqual(reversed.sources[1].rects,[{x:118,y:0,width:12,height:30}]);
  assert.deepEqual(reversed.sources[2].rects,[{x:32,y:0,width:18,height:30}]);
  // A smaller upright font must remain centered in the parent strut.
  // Reverse the writing direction and compare against the same baseline.
  for (const size of [1,3,4,7.5,10]) {
    const metrics=[...fonts,{fontSize:size,ascent:size*0.75,descent:size*0.25}];
    for (const writingMode of ['vertical-lr','vertical-rl']) {
      const test={fonts:metrics,...doc(node(null,{writingMode,width:41,height:80,fontKey:1}),
        node(0,{display:'inline',fontKey:2,writingMode,textOrientation:'upright',padding:{top:1}}))};
      const {sources}=invoke(test).result;
      const r=sources[1].rects[0];
      assert.equal(sources[0].firstBaseline,5);
      assert.equal(r.width,size);
      assert.equal(r.x+size/2,writingMode==='vertical-lr'?5:36);
      test.nodes[1].style.fontKey=3;
      assert.equal(invoke(test,true),null);
    }
  }
  const strut=invoke({fonts,...doc(node(null,{width:100,fontKey:1,lineHeight:2}),
    node(0,{display:'inline',fontKey:1}),node(1,{display:'inline-block',width:10,height:6}))}).result;
  assert.deepEqual(strut.sources[1].rects,[{x:0,y:5,width:10,height:10}]);
  assert.equal(strut.sources[0].firstBaseline,13);
  const collapsedWrap=invoke(doc(node(null,{display:'flex',width:80,flexWrap:'wrap',alignItems:'flex-start'}),
    node(0,{width:90,height:10,flexShrink:0}),node(0,{width:45,height:40,visibility:'collapse'}),
    node(0,{width:15,height:8}))).result;
  assert.equal(collapsedWrap.sources[0].height,50);
  assert.deepEqual(collapsedWrap.sources[3].rects,[{x:0,y:10,width:15,height:8}]);
  // Wrapping depends on the whole word, including the prefix outside
  // the span. Refit the same sources at a width that admits the trailer.
  for (const prefix of [1,2,5,13]) {
    const w=(prefix+2)*5;
    const run={fonts,...doc(node(null,{width:w,fontKey:1}),{parent:0,text:'a'.repeat(prefix)},
      node(0,{display:'inline',fontKey:1}),{parent:2,text:'bc de'})};
    const narrow=invoke(run).result.sources;
    assert.equal(narrow[0].height,20);
    assert.deepEqual(narrow[2].rects,[{x:w-10,y:0,width:10,height:10},{x:0,y:10,width:10,height:10}]);
    for (const retain of ['copy','in-place','fresh']) {
      const cycle=[{set:[{node:0,style:{width:w+15,fontKey:1}}]}];
      const refit=invoke({...run,updates:{iterations:1,retain,cycle}}).result.sources;
      assert.deepEqual(refit[2].rects,[{x:w-10,y:0,width:25,height:10}]);
      assert.equal(refit[3].x,0);
    }
  }
  // Asymmetric cloned decoration must be counted on both sides of
  // each run, including when the two fragments touch after a wrap.
  for (const left of [1,3,7]) {
    const right=left+2;
    const w=left+right+10;
    const rtl={fonts,...doc(node(null,{direction:'rtl',unicodeBidi:'bidi-override',fontKey:1,width:2*w}),
      node(0,{display:'inline',direction:'rtl',boxDecorationBreak:'clone',padding:{left,right}}),
      {parent:1,text:'AB'},node(1,{display:'inline',direction:'ltr',unicodeBidi:'embed'}),
      {parent:3,text:'cd '},node(0,{display:'inline',direction:'ltr',unicodeBidi:'embed'}),{parent:5,text:'ef'})};
    const boxes=invoke(rtl).result.sources;
    assert.deepEqual(boxes[1].rects,[{x:w,y:0,width:w,height:10},{x:0,y:0,width:w,height:10}]);
    assert.equal(boxes[2].rects[0].x,w+left);
    assert.deepEqual(boxes[4].rects,[{x:left,y:0,width:10,height:10}]);
    assert.equal(boxes[6].rects[0].y,10);
  }
  // An external font table is authoritative for baseline geometry.
  // A float continues to exclude a following formatting context only
  // until its own bottom, including when the new context must clear it.
  for (const ascent of [3,4,5]) for (const w of [50,100]) {
    const mixed={fonts:[...fonts,{fontSize:6,ascent,descent:6-ascent}],...doc(
      node(null,{width:100,fontKey:1}),{parent:0,text:'ab'},
      node(0,{display:'inline',fontKey:2,paddingLeft:2,marginLeft:1}),{parent:2,text:'xy'},
      node(0,{float:'left',width:15,height:23}),
      node(0,{display:'flex',fontKey:1,width:w}),{parent:5,text:'aa'},
      node(5,{display:'inline-block',width:11,height:12}),{parent:5,text:' bb'},
      {parent:0,text:'a '},node(0,{display:'contents',fontKey:2}),{parent:10,text:'z'})};
    const rows=invoke(mixed).result.sources;
    assert.deepEqual(rows[2].rects,[{x:26,y:8-ascent,width:8,height:6}]);
    assert.equal(rows[3].x,2);
    assert.equal(rows[5].x,w>85?0:15);
    assert.equal(rows[5].y,w>85?23:10);
    assert.equal(rows[7].x,10);
    assert.equal(rows[8].x,21);
    assert.equal(rows[11].x,10);
    assert.equal(rows[11].y,rows[9].y+8-ascent);
  }
  const deep={fonts,...doc(node(null,{width:20,fontKey:1}))};
  for (let i=0;i<260;i++) deep.nodes.push(node(i,{display:'inline'}));
  deep.nodes.push({parent:260,text:'overflow'});
  assert.equal(invoke(deep,true),null);
  // The minimum and max-content contribution bound a growing track.
  // Resolve the same three cases near the end of a tall fixed template.
  for (const maxWidth of [10,75,140]) {
    const tracks=Array(1000).fill(2);
    const scene=doc(node(null,{display:'grid',width:100,gridTemplateColumns:[{minmax:[40,'max-content']},{fr:1}],gridTemplateRows:tracks}),
      {...node(0,{gridColumnStart:1,gridRowStart:900}),measure:{minWidth:0,maxWidth,height:2}},
      node(0,{gridColumnStart:2,gridRowStart:900}));
    const sources=invoke(scene).result.sources;
    const first=Math.max(40,Math.min(maxWidth,100));
    assert.equal(sources[0].height,2000);
    assert.deepEqual(sources[2].rects,[{x:first,y:1798,width:100-first,height:2}]);
    // A nonuniform long track list must never be silently compressed.
    tracks[998]=4;
    assert.equal(invoke(scene,true),null);
  }
  const columnsOnly=doc(node(null,{display:'grid',gridAutoFlow:'column dense',gridAutoColumns:5,columnGap:1}),
    ...Array.from({length:260},()=>node(0,{height:6})));
  assert.deepEqual(invoke(columnsOnly).result.sources.at(-1).rects,[{x:1554,y:0,width:5,height:6}]);
  const storyText={fonts,...doc(node(null,{width:60,fontKey:1}),node(0,{height:10}),
    node(0,{float:'left',width:8,height:8,border:1,marginRight:5}),node(0,{fontKey:1}),
    {parent:3,text:'ab cd ef gh ij'})};
  assert.deepEqual(invoke(storyText).result.sources[4].rects,[
    {x:15,y:10,width:40,height:10},{x:0,y:20,width:25,height:10}]);
  for (const retain of ['copy','in-place','fresh']) {
    const updates={iterations:1,retain,cycle:[{set:[{node:4,text:'new'}]}]};
    assert.deepEqual(invoke({...storyText,updates}).result.sources[4].rects,[{x:15,y:10,width:15,height:10}]);
  }
  const paragraph={fonts,...doc(node(null,{width:20,fontKey:1}),{parent:0,text:'ab '},
    {parent:0,text:'\n'},{parent:0,text:' cd'})};
  const lines=invoke(paragraph).result.sources;
  assert.equal(lines[0].height,20);
  assert.equal(lines[2].text,'\n');
  assert.deepEqual(lines[2].rects,[]);
  assert.deepEqual(lines[3].rects,[{x:0,y:10,width:10,height:10}]);
  const resize=[{set:[{node:0,style:{width:30,fontKey:1}}]}];
  for (const retain of ['copy','in-place','fresh']) {
    const wide=invoke({...paragraph,updates:{iterations:1,retain,cycle:resize}}).result.sources;
    assert.equal(wide[0].height,10);
    assert.deepEqual(wide[2].rects,[{x:10,y:0,width:5,height:10}]);
    assert.equal(wide[3].x,15);
  }
  const hidden=doc(node(null),node(0,{display:'none'}),node(1,{width:30}),node(0,{height:14}));
  assert.deepEqual(invoke(hidden).result.sources.map(r=>r.firstBox),[0,null,null,1]);
  const ops=[{op:'insert',parent:0,before:1,style:{height:10}},
    {op:'move',node:2,parent:0,before:1},{op:'remove',node:1},{op:'destroy',node:1}];
  const moved=invoke({...doc(node(null),node(0),node(0,{height:20})),updates:{iterations:1,cycle:[{ops}]}}).result;
  assert.deepEqual(moved.sources.map(r=>r.firstBox),[0,null,2,1]);
  assert.equal(moved.sources[2].y,10);
  const invalid=[{},doc(),doc(node(0)),{...page,unknown:true},doc(node(null,{width:-20})),
    doc(node(null),node(2)),doc(node(null,{display:'block inline'})),{...page,updates:{iterations:1,cycle:[]}},
    {...page,updates:{iterations:1,cycle:[{ops:[{op:'move',node:1,parent:1}]}]}}];
  for (const bad of invalid) assert.equal(invoke(bad,true),null);
  for (const change of [{node:0,text:'not a text source'},{node:1,text:12}]) {
    assert.equal(invoke({...paragraph,updates:{iterations:1,cycle:[{set:[change]}]}},true),null);
  }
  const trial=invoke({...page,benchmark:{iterations:3}});
  assert.equal(trial.stats.layoutNs.length,3);
  assert.deepEqual(trial.result,invoke(page).result);
  const depth=doc(node(null));
  for (let i=0;i<256;i++) depth.nodes.push(node(i,{display:i%2?'flex':'block'}));
  assert.equal(invoke(depth).result.sources.length,257);
  depth.nodes.push(node(256));
  assert.equal(invoke(depth,true),null);
  const image=doc(node(null),{...node(0,{width:140}),natural:{aspectRatio:2}});
  const cycle=[{set:[{node:1,style:{display:'none'}}]},{set:[{node:1,style:{width:140}}]}];
  for (const retain of ['in-place','copy','fresh']) {
    assert.equal(invoke({...image,updates:{iterations:2,retain,cycle}}).result.sources[1].height,70);
  }
  console.log('smoke passed');
}

function mismatch(expected,actual,path='') {
  if (typeof expected==='number') return Number.isFinite(actual)&&Math.abs(expected-actual)<=0.02?null:{path,expected,actual};
  if (expected===null || typeof expected!=='object') return expected===actual?null:{path,expected,actual};
  if (Array.isArray(expected) && expected.length!==actual?.length)
    return {path:path+'.length',expected:expected.length,actual:actual?.length};
  for (const [k,v] of Object.entries(expected)) {
    const fail=mismatch(v,actual?.[k],path?path+'.'+k:k);
    if (fail) return fail;
  }
}
function fixtures(kind) {
  return readdirSync(join(root,kind)).filter(name=>name.endsWith('.json')&&name.includes(only))
    .sort().map(name=>JSON.parse(readFileSync(join(root,kind,name),'utf8')));
}
function report(results) {
  if (json) writeFileSync(json,JSON.stringify(results,null,2)+'\n');
  console.log('matched',results.passed.length,'unsupported',results.unsupported.length,'different',results.failures.length);
  for (const failure of results.failures.slice(0,4)) console.error(JSON.stringify(failure));
  if (results.failures.length || !results.passed.length || args.includes('--strict')&&results.unsupported.length) process.exitCode=1;
}
function spec() {
  const results={passed:[],unsupported:[],failures:[]};
  for (const {name,input,expected} of fixtures('spec')) {
    const response=invoke(input,true);
    if (!response) {results.unsupported.push(name);continue;}
    const fail=mismatch(expected,response.result);
    if (fail) results.failures.push({name,...fail});
    else results.passed.push(name);
  }
  report(results);
}

const retain=option('--keep','in-place');
assert.ok(['in-place','copy','fresh'].includes(retain));
function compare(results,name,base,cycle,expected) {
  const updates={cycle,retain,iterations:cycle.length};
  const trial=invoke({...base,updates});
  const fresh=expected??invoke({...base,updates:{...updates,retain:'fresh'}}).result;
  const fail=mismatch(fresh,trial.result);
  if (fail) results.failures.push({name,...fail});
  else results.passed.push(name);
}
function fixtureUpdates() {
  const results={passed:[],unsupported:[],failures:[]};
  for (const kind of ['spec','chrome']) for (const fixture of fixtures(kind)) {
    const {input}=fixture;
    const name=kind+'/'+fixture.name;
    const basic=invoke(input,true);
    if (!basic) {results.unsupported.push(name);continue;}
    const {width,height}=input.viewport;
    const index=input.nodes.length-1, style=input.nodes[index].style??{};
    const set=style=>({set:[{node:index,style}]});
    // Hide/show the last leaf and change the viewport. Restoring both must
    // reproduce all geometry, links and overflow metadata byte for byte.
    const cycle=[set({...style,display:'none'}),{viewport:{width:width+17,height:height+9}},
      set(style),{viewport:input.viewport}];
    compare(results,name,input,cycle,basic.result);
  }
  report(results);
}
function fuzz() {
  const results={passed:[],unsupported:[],failures:[]};
  const first=Number(option('--first',1)), seeds=Number(option('--seeds',30));
  assert.ok(Number.isSafeInteger(seeds)&&seeds>0&&Number.isSafeInteger(first));
  for (let seed=first;seed<first+seeds;seed++) {
    let state=seed;
    const random=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)>>>8)%n;
    const mode=()=>['block','flex','grid'][random(3)];
    const container=display=>({display,width:220+random(150),padding:random(6),rowGap:4,columnGap:7,
      ...(display==='grid'?{gridTemplateColumns:[80,{fr:1},{fr:2}]}:{}),
      ...(display==='flex'?{flexWrap:'wrap',alignItems:random(2)?'center':'stretch'}:{})});
    const leaf=()=>({height:5+random(38),width:15+random(100),margin:random(5),flexGrow:random(2)});
    const input=doc(node(null,container(mode())));
    for (let branch=0;branch<4;branch++) {
      const parent=input.nodes.push(node(0,container(mode())))-1;
      for (let i=0;i<5;i++) input.nodes.push(node(parent,leaf()));
    }
    const cycle=[];
    for (let i=0;i<8;i++) {
      const id=1+random(24);
      const style=(id-1)%6===0?container(mode()):leaf();
      if (random(7)===0) style.display='none';
      cycle.push({set:[{node:id,style}]});
    }
    const moved=2+random(5);
    cycle.splice(3,0,{ops:[{op:'move',node:moved,parent:7,before:8},
      {op:'insert',parent:13,style:leaf()},{op:'remove',node:24}]});
    cycle.push({ops:[{op:'destroy',node:24}]},{viewport:{width:500+random(250),height:360+random(250)}});
    // Test a prefix ending with a retained edit as well as a structural edit
    // and a final cold viewport pass. Later resizes must not mask stale data.
    for (const n of [3,4,9,cycle.length]) compare(results,seed+'/'+n,input,cycle.slice(0,n));
  }
  report(results);
}
// Materialize edits into an independent document to compare a warm
// update against an actual one-shot layout. Check both the changed and
// the restored tree, including the last width of the resize sequence.
async function sceneUpdates() {
  const {scenes,scene}=await import('./scenes.mjs');
  const results={passed:[],unsupported:[],failures:[]};
  for (const group of scenes) {
    const {input,scenarios}=scene(group,args.includes('--small'));
    for (const [id,cycle] of Object.entries(scenarios)) {
      const name=group+'/'+id;
      if (!name.includes(only)) continue;
      const document=structuredClone(input);
      for (const [i,step] of cycle.entries()) {
        if (step.viewport) document.viewport=step.viewport;
        for (const {node,...change} of step.set??[]) Object.assign(document.nodes[node],change);
        if (!i||i===cycle.length-1) compare(results,name+'/'+(i+1),input,cycle.slice(0,i+1),invoke(document).result);
      }
    }
  }
  report(results);
}
async function bench(incremental) {
  const {names,workload,updates}=await import('./workloads.mjs');
  const {scenes,scene,comparison}=await import('./scenes.mjs');
  const stories=task==='bench-scenes';
  const results={};
  const reference=option('--baseline',null);
  const baseline=reference?JSON.parse(readFileSync(reference)):null;
  const limit=Number(option('--max-regression',5));
  assert.ok(Number.isInteger(iterations)&&iterations>0&&Number.isFinite(limit));
  for (const workloadName of stories?scenes:names) {
    if (args.includes('--small')&&(workloadName.endsWith('0k')||workloadName.startsWith('grid-'))) continue;
    if (only && !workloadName.includes(only.split('/')[0])) continue;
    const story=stories?scene(workloadName,args.includes('--small')):null;
    const input=story?.input??workload(workloadName);
    const scenarios=story?.scenarios??(incremental?(args.includes('--comparison')?comparison(input):updates(input)):{cold:null});
    for (const [scenario,cycle] of Object.entries(scenarios)) {
      const name=incremental?workloadName+'/'+scenario:workloadName;
      if (!name.includes(only)) continue;
      const mode=incremental?{updates:{cycle,retain,iterations}}:{benchmark:{iterations}};
      const p=spawnSync(cli,['--stats-only'],{input:JSON.stringify({...input,...mode}),encoding:'utf8',maxBuffer:32*1024*1024});
      if (p.error) throw p.error;
      assert.equal(p.status,0,name+' '+(p.signal||p.stderr));
      const stats=JSON.parse(p.stderr);
      const sorted=stats.layoutNs.slice().sort((a,b)=>a-b);
      assert.equal(sorted.length,iterations);
      const medianNs=(sorted[Math.floor(iterations/2)]+sorted[Math.floor((iterations-1)/2)])/2;
      const p95Ns=sorted[Math.ceil(iterations*.95)-1];
      results[name]={nodes:input.nodes.length,medianNs,p95Ns,...stats};
      let diff='';
      if (baseline) {
        assert.ok(baseline[name]?.medianNs>0 && baseline[name]?.nodes===input.nodes.length,'Incompatible baseline for '+name);
        const delta=100*(medianNs/baseline[name].medianNs-1);
        diff=' '+delta.toFixed(2)+'%';
        if (delta>limit) process.exitCode=1;
      }
      console.log(name,'median',medianNs,'ns p95',p95Ns,'ns',diff);
    }
  }
  assert.ok(Object.keys(results).length,'No workloads selected');
  if (json) writeFileSync(json,JSON.stringify(results,null,2)+'\n');
}

// The upstream observer uses a zero-size ambient font. Grid lanes use
// one em of the element's selected font as their tie threshold. Supply
// this used value explicitly to both engines in that observer mode.
function withFontMetrics(input) {
  return {...input,nodes:input.nodes.map(node=>{
    const style=node.style;
    if (!style?.display?.endsWith('grid-lanes')||style.itemTolerance!==undefined) return node;
    const em=input.fonts?.[(style.fontKey??0)-1]?.fontSize??0;
    return {...node,style:{...style,itemTolerance:em}};
  })};
}
async function chrome() {
  const upstreamFont=args.includes('--upstream-font');
  const {readBoxes,openBrowser,scrollbarMetrics}=await import('./browser.mjs');
  const path=option('--chrome',process.env.CHROMIUM);
  const browser=await openBrowser(path);
  let classic,classicPage,metrics,experimental,lanesPage;
  const results={passed:[],unsupported:[],failures:[]};
  try {
    const normal=await browser.newPage();
    for (const {name,input:original} of fixtures('chrome')) {
      const input=upstreamFont?withFontMetrics(original):original;
      if (input.scrollbars&&!classic) {
        classic=await openBrowser(path,true);
        classicPage=await classic.newPage();
        metrics=await classicPage.evaluate(scrollbarMetrics);
      }
      const lanes=input.nodes.some(n=>n.style?.display?.endsWith('grid-lanes'));
      if (lanes&&!experimental) {
        experimental=await openBrowser(path,false,true);
        lanesPage=await experimental.newPage();
      }
      const page=lanes?lanesPage:input.scrollbars?classicPage:normal;
      const response=invoke(input.scrollbars?{...input,scrollbars:metrics}:input,true);
      if (!response) {results.unsupported.push(name);continue;}
      await page.setViewportSize(input.viewport);
      const boxes=await page.evaluate(readBoxes,upstreamFont?{...input,upstreamFont}:input);
      if (!boxes) {results.unsupported.push(name);continue;}
      const fail=mismatch(boxes,response.result.sources,'sources');
      if (fail) results.failures.push({name,...fail});
      else results.passed.push(name);
    }
  } finally {await experimental?.close();await classic?.close();await browser.close();}
  report(results);
}
const task=args[0]||'smoke';
if (task==='smoke') smoke();
else if (task==='spec') spec();
else if (task==='fixture-updates') fixtureUpdates();
else if (task==='fuzz-updates') fuzz();
else if (task==='scene-updates') await sceneUpdates();
else if (task==='bench'||task==='bench-updates'||task==='bench-scenes') await bench(task!=='bench');
else if (task==='chrome-diff') await chrome();
else throw Error('Unknown command '+task);
