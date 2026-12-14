// Ported retained-layout scenarios compare the complete public result,
// including fragment chains, per-source rectangles and shaped text.
import assert from 'node:assert/strict';

export function retainedContracts(invoke, doc, node) {
  const fonts=[{fontSize:10,ascent:8,descent:2,lineGap:0}];
  const root=()=>node(null,{fontKey:1});
  const inline=parent=>node(parent,{display:'inline'});
  const flex=parent=>node(parent,{display:'flex'});
  const text=(parent,text)=>({parent,text});
  const move=(node,parent,before)=>({op:'move',node,parent,before});
  function shift(name,nodes,ops) {
    const run=retain=>invoke({fonts,...doc(...nodes),updates:{iterations:1,retain,cycle:[{ops}]}}).result;
    const fresh=run('fresh');
    assert.ok(fresh.fragments.length>1);
    assert.deepEqual(run('in-place'),fresh,name);
    assert.deepEqual(run('copy'),fresh,name);
  }
  shift('aMoveDownKeepsRangesNotLaidOutYet',[
    root(),node(0),inline(1),node(2),node(0),node(3),node(4),node(6),flex(7),node(8),node(9)
  ],[move(8,5)]);
  shift('aMoveUpKeepsTheChainsOfKeptBoxes',[
    root(),node(0),node(1),flex(2),node(1),text(2,'word'),node(4),inline(3),node(4)
  ],[move(3,8)]);
  shift('afterARefusedMoveTheFlowTailIsWrittenAgain',[
    root(),node(0),text(1,'longer x ab x word x word longer'),node(0),node(3),node(1),
    node(4),node(4),node(4),node(8),inline(5),inline(9),node(10),node(11),
    text(6,'x longer ab word ab x x'),text(7,'longer')
  ],[{op:'remove',node:1}]);
  shift('aMoveUpKeepsTheTextsOfBoxesNotLaidOutYet',[
    root(),node(0),node(1),node(0),node(3),node(2),text(1,'x'),node(2),node(2),node(8),
    inline(9),node(10),node(5,{width:20}),node(4),text(12,'ab x longer longer x word x'),flex(13)
  ],[move(8,2,7),move(5,15)]);
}

export function gridFragmentContracts(invoke,doc,node) {
  // Grid §11.6 discards the gap before the first row on a new page.
  const heights=[27,31,19];
  const grid=doc(node(null,{display:'grid',gridTemplateColumns:[41,82],gridTemplateRows:heights,rowGap:7}),
    ...heights.flatMap(height=>[0,1].map(()=>node(0,{height,breakInside:'avoid'}))));
  for (const [height,step,expected] of [[65,83,[0,34,83]],[40,59,[0,59,118]]]) {
    const frames=Array.from({length:height===65?2:3},(_,i)=>({x:0,y:step*i,width:123,height}));
    const output=invoke({...grid,viewport:{width:123,height},fragmentation:{kind:'page',frames}}).result;
    assert.equal(output.sources[0].rects.length,frames.length);
    for (let i=0;i<6;i++) {
      const row=i>>1;
      const source=output.sources[i+1];
      assert.deepEqual(source.rects,[{x:i%2?41:0,y:expected[row],width:i%2?82:41,height:heights[row]}]);
      const fragment=output.fragments[output.boxes[source.firstBox].firstFragment];
      assert.equal(fragment.fragmentainer,height===65?Number(row===2):row);
    }
  }
  for (const [gridMode,writingMode] of [['vertical-lr','vertical-rl'],['vertical-rl','vertical-lr']]) {
    const frames=[{x:10,y:20,width:23,height:41},{x:100,y:90,width:17,height:41}];
    const child=()=>node(0,{writingMode,breakInside:'avoid'});
    const output=invoke({fragmentation:{kind:'page',writingMode,frames},
      ...doc(node(null,{display:'grid',writingMode:gridMode,gridTemplateColumns:[41],gridTemplateRows:[17,23],rowGap:5}),
        child(),child())}).result;
    assert.deepEqual(output.sources[2].rects,[frames[0]]);
    assert.deepEqual(output.sources[1].rects,[frames[1]]);
  }
}
