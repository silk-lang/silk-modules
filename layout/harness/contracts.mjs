// Ported from css-layout/src/positioned_tests.original. The native harness exposes
// generated boxes, source mappings, fragment links and scrollable overflow.
import assert from 'node:assert/strict';

export function positionedContracts(invoke, doc, node) {
  function child(parent, x, y, width, height, style={}) {
    return node(parent,{position:'absolute',insetLeft:x,insetTop:y,width,height,...style});
  }
  // blockStaticPositionFlattensContentsAndIgnoresRelativeShift
  const flat = invoke(doc(
    node(null,{position:'relative',width:200,height:100,direction:'rtl'}),
    node(0,{display:'contents'}), node(1,{position:'relative',height:30,insetTop:50}),
    node(1,{display:'none'}), node(3,{position:'absolute',width:90,height:90}),
    node(1,{position:'absolute',width:40,height:20})
  )).result.sources;
  assert.deepEqual(flat.map(s=>s.firstBox),[0,null,1,null,null,2]);
  assert.deepEqual([flat[5].x,flat[5].y,flat[2].y,flat[4].width,flat[4].height],[160,30,50,0,0]);

  // absoluteInsetStretchClampsAndInvertedRectangleReducesEndInset
  const stretch = invoke(doc(node(null,{position:'relative',width:200,height:100}),
    node(0,{position:'absolute',maxWidth:80,height:20,insetLeft:10,insetRight:30}),
    node(0,{position:'absolute',width:40,height:20,insetTop:120,insetBottom:30,marginTop:'auto',marginBottom:'auto'})
  )).result.sources;
  assert.deepEqual([stretch[1].width,stretch[1].x,stretch[2].y],[80,10,110]);

  // Compare each prefix with an independently reconstructed tree. Check
  // fragment lists explicitly so a link cycle cannot pass by coincidence.
  function updates(input) {
    const cycle=[];
    const current=structuredClone(input);
    return (id,overrides,hits=0)=>{
      const style={...current.nodes[id].style,...overrides};
      cycle.push({set:[{node:id,style}]});
      current.nodes[id].style=style;
      const trial=invoke({...input,updates:{retain:'in-place',iterations:cycle.length,cycle}});
      assert.deepEqual(trial.result,invoke(current).result);
      if (hits) assert.ok(trial.stats.reusedLayouts>=hits);
      const fragments=trial.result.fragments;
      for (const fragment of fragments) {
        let steps=0;
        for (let k=fragment.firstChild;k!=null;k=fragments[k].nextSibling)
          assert.ok(++steps<=fragments.length);
      }
      return trial.result.sources;
    };
  }
  function anchored(count,marginLeft) {
    const input=doc(node(null,{width:400}),node(0,{position:'relative',width:400}),
      node(1,{position:'relative',height:100}));
    for (let i=0;i<count;i++) input.nodes.push(child(2,i*20,6,10,4,{marginLeft}));
    return updates(input);
  }
  // insetAnchoredBoxesStayAcrossContainingBlockChanges
  const three=anchored(3,1);
  let rows=three(1,{width:300},3);
  assert.deepEqual(rows.slice(3).map(s=>[s.x,s.y,s.width]),[[1,6,10],[21,6,10],[41,6,10]]);
  rows=three(2,{borderLeft:5,borderTop:2});
  assert.deepEqual(rows.slice(3).map(s=>[s.x,s.y]),[[6,8],[26,8],[46,8]]);
  rows=three(4,{insetLeft:100,marginLeft:0});
  assert.deepEqual([rows[4].x,rows[5].x],[105,46]);

  // insetAnchoredRunsAreKeptAtOnce
  const six=anchored(6,0);
  const widths=[300,350,320,60,50,340];
  for (const width of widths) {
    rows=six(1,{width},6);
    assert.deepEqual(rows.slice(3).map(s=>s.x),[0,20,40,60,80,100]);
    if (width<100) assert.equal(rows[2].scrollableOverflowWidth,110);
  }
  rows=six(6,{insetLeft:200});
  assert.deepEqual([rows[6].x,rows[7].x],[200,80]);
  for (const width of widths.slice(0,3)) {
    rows=six(1,{width});
    assert.deepEqual([rows[6].x,rows[8].x],[200,100]);
  }

  // normalFlowContainerWithAbsoluteChildReusesAndRestoresOverflow
  const cards=doc(node(null),node(0,{position:'relative',width:100,height:50}),
    node(1,{width:40,height:20}),child(1,150,0,20,20),node(0,{width:100,height:50}));
  const card=updates(cards);
  assert.equal(invoke(cards).result.sources[1].scrollableOverflowWidth,170);
  assert.equal(card(4,{height:80},1)[1].scrollableOverflowWidth,170);
  assert.equal(card(3,{insetLeft:10})[1].scrollableOverflowWidth,100);

  // fixedShellWithNestedAbsoluteReusesWithoutCyclesAndRestoresOverflow
  const shell=doc(node(null),child(0,0,0,400,300,{position:'fixed'}),
    node(1,{position:'relative',width:200,height:40}),node(2,{width:60,height:20}),
    node(2,{width:60,height:20}),child(2,260,0,30,4),node(1,{width:100,height:50}));
  const tabs=updates(shell);
  assert.equal(invoke(shell).result.sources[2].scrollableOverflowWidth,290);
  assert.equal(tabs(6,{height:80})[2].scrollableOverflowWidth,290);
  assert.equal(tabs(5,{insetLeft:10})[2].scrollableOverflowWidth,200);
}

// blockContentsFlattensAndOutOfFlowDoesNotStack
export function blockContracts(invoke, doc, node) {
  const sources = invoke(doc(
    node(null,{width:200}), node(0,{display:'contents'}),
    node(1,{width:20,height:10}), node(1,{position:'absolute',width:10,height:100}),
    node(0,{width:20,height:15})
  )).result.sources;
  assert.deepEqual(sources.map(s=>s.firstBox),[0,null,1,2,3]);
  assert.deepEqual([sources[2].y,sources[4].y,sources[0].height],[0,10,25]);
}

// Engine output retains source identity when the root stops generating a box.
export function engineContracts(invoke, doc, node) {
  // Grid item inset changes must reach the generated box through contents.
  const itemStyle={width:100,height:100,boxSizing:'border-box',flexShrink:0};
  const itemDoc=doc(node(null,{display:'grid'}),node(0,{display:'contents'}),
    node(1,itemStyle),node(2,{height:5}));
  const updated=invoke({...itemDoc,updates:{retain:'in-place',iterations:1,
    cycle:[{set:[{node:2,style:{...itemStyle,padding:10}}]}]}}).result.sources;
  assert.equal(updated[1].firstBox,null);
  assert.deepEqual([updated[2].width,updated[2].height,updated[3].width],[100,100,80]);

  const initial={...doc(node(null,{width:100,height:100}),node(0,{width:300,height:200})),
    viewport:{width:100,height:100}};
  const show=invoke(initial).result;
  assert.deepEqual(show.viewportOverflow,{x:0,y:0,width:300,height:200});
  const cycle=[{viewport:{width:60,height:40},set:[{node:0,style:{display:'none'}}]},
    {set:[{node:0,style:{display:'contents'}}]}];
  for (const retain of ['in-place','copy']) {
    const hidden=invoke({...initial,updates:{retain,iterations:1,cycle}}).result;
    assert.deepEqual(hidden.viewportOverflow,{x:0,y:0,width:60,height:40});
    assert.deepEqual(hidden.sources.map(s=>[s.firstBox,s.width,s.height]),[[null,0,0],[null,0,0]]);
    const flat=invoke({...initial,updates:{retain,iterations:2,cycle}}).result;
    assert.deepEqual(flat.viewportOverflow,show.viewportOverflow);
    assert.deepEqual(flat.sources.map(s=>[s.firstBox,s.width,s.height]),[[null,0,0],[0,300,200]]);
  }

  const split=invoke({...doc(node(null,{width:100}),
    node(0,{display:'inline',boxDecorationBreak:'clone',border:2}),
    node(1,{width:5,height:15}),node(1,{width:10,height:20})),viewport:{width:100,height:100}}).result;
  assert.deepEqual(split.sources[1].rects,[
    {x:0,y:-2,width:4,height:4},{x:0,y:0,width:100,height:35},{x:0,y:33,width:4,height:4}
  ]);
}
