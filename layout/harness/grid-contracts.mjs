import assert from 'node:assert/strict';

export function gridPositionedContracts(invoke, doc, node) {
  const grid={display:'grid',position:'relative',width:300,height:200,columnGap:10,rowGap:20,
    gridTemplateColumns:[80,120],gridTemplateRows:[50,90]};
  const alternative={...grid,gridTemplateColumns:[40,160],gridTemplateRows:[30,110]};
  const absolute={position:'absolute',insetLeft:0,insetRight:0,insetTop:0,insetBottom:0};
  const cell=(x,y)=>({...absolute,gridColumnStart:x,gridColumnEnd:x+1,gridRowStart:y,gridRowEnd:y+1});
  const rect=(x,y,width,height)=>({x,y,width,height});
  const style=(node,style)=>({set:[{node,style}]});
  function verify(test,changes,expected) {
    for (const retain of ['fresh','in-place','copy']) {
      const result=invoke({...test,viewport:{width:500,height:500},updates:{retain,iterations:changes.length,cycle:changes}}).result;
      for (const [source,bounds] of Object.entries(expected)) assert.deepEqual(result.sources[source].rects,[bounds]);
    }
  }
  // Siblings retain independent areas. Placement and template edits can
  // invalidate different portions of the retained computation.
  verify(doc(node(null,grid),node(0,cell(1,1)),node(0,cell(2,2))),[{}],
    {1:rect(0,0,80,50),2:rect(90,70,120,90)});
  const moved=doc(node(null,grid),node(0,cell(1,1)));
  verify(moved,[{}],{1:rect(0,0,80,50)});
  verify(moved,[style(1,cell(2,2))],{1:rect(90,70,120,90)});
  verify(moved,[style(1,cell(2,2)),style(1,cell(1,2))],{1:rect(0,70,80,90)});
  verify(doc(node(null,grid),node(0,cell(2,2))),[style(0,alternative),{}],{1:rect(50,50,160,110)});
  const siblings=doc(node(null),node(0,{height:20}),node(0,grid),node(2,cell(2,2)),node(0,alternative),node(4,cell(2,2)));
  for (const ops of [[],[{op:'insert',parent:1,style:{height:0}}]]) {
    verify(siblings,[{ops}],{3:rect(90,90,120,90),5:rect(50,270,160,110)});
  }
  const transitions=doc(node(null,{position:'relative',width:500,height:400}),node(0,{height:20}),
    node(0,grid),node(2,cell(2,2)));
  const block={display:'flow-root',position:'relative',width:300,height:200};
  const edits=[{},style(2,block),style(2,grid),style(2,{...grid,position:'static'}),style(2,grid)];
  const original=rect(90,90,120,90);
  const boxes=[original,rect(0,20,300,200),original,rect(0,0,500,400),original];
  for (let i=0;i<edits.length;i++) verify(transitions,edits.slice(0,i+1),{3:boxes[i]});

  // The unreachable item must not enlarge the auto-area cover.
  const frames=[rect(0,0,100,60),rect(0,200,160,80)];
  const fixed={...absolute,display:'grid',position:'fixed',overflowX:'auto',overflowY:'auto',columnGap:10,rowGap:20,
    gridTemplateColumns:[20,{fr:1}],gridTemplateRows:[10,{fr:1}]};
  const pages=invoke({fragmentation:{kind:'page',frames},...doc(node(null),node(0,{height:10}),
    node(0,{height:10,breakBefore:'page'}),node(0,fixed),node(3,{width:10,height:500,marginLeft:-200}),
    node(3,cell(2,2)),node(3,absolute))}).result;
  assert.deepEqual(pages.sources[5].rects,[rect(30,30,70,30),rect(30,230,130,50)]);
  assert.deepEqual(pages.sources[6].rects,frames);
}
