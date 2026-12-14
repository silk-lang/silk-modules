import assert from 'node:assert/strict';

export function containmentContracts(invoke, doc, node) {
  for (const [contain,height] of [['size',0],['inline-size',80],['layout size',0],['content',80]]) {
    const boxes = invoke(doc(node(null,{width:300}),node(0,{contain}),node(1,{width:120,height:80}))).result.sources;
    assert.deepEqual([boxes[1].height,boxes[2].width,boxes[2].height],[height,120,80],contain);
  }
  for (const contain of ['layout','layout size','content']) {
    const boxes = invoke(doc(node(null),node(0,{width:100,height:60,contain}),
      node(1,{position:'fixed',width:10,height:10,insetRight:0,insetBottom:0}))).result.sources;
    assert.deepEqual([boxes[2].x,boxes[2].y],[90,50],contain);
  }
}
