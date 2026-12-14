import { strict as assert } from 'node:assert';
import { frame, snapshot } from './bridge.mjs';
export async function verify(entry) {
  switch (entry.split('/').pop()) {
    case 'app.js':
    case 'counter.js':
      assert.equal(__ui.dispatch(0,3,10,20), true);
      assert.equal(__ui.dispatch(2,3,10,20), false);
      await Promise.resolve();
      if (entry.endsWith('counter.js')) assert.equal(globalThis.lastPoint,'10,20');
      else assert.deepEqual(globalThis.log,['root capture 1','button 10,20 true','root bubble 3']);
      assert.equal(snapshot().rows.find(row=>row[0]===4)[1],'Clicked 1');
      break;
    case 'selection.js':
      __ui.dispatch(0,1,0,0);
      __ui.dispatch(3,1,460,0);
      __ui.dispatch(1,1,460,0);
      selectionAfterDrag();
      __ui.dispatch(0,1,12,0);
      selectionAfterPreventedPress();
      break;
    case 'terminal-input.js':
      __ui.dispatch(0,2,50,40);
      afterPress();
      __ui.dispatch(7,3,0,0,{key:'Enter',code:'Enter'});
      __ui.dispatch(11,3,0,0,{value:'echo hi',selectionStart:7,selectionEnd:7,inputType:'insertText'});
      afterTyping();
      assert.equal(terminalChecked,true);
      break;
    case 'selectors.js': assert.equal(selectorsChecked,true); break;
    case 'computed-style.js': assert.equal(computedStyleChecked,true); break;
    case 'geometry.js':
      for (let i=0;i<3;i++) { frame(i*16); geometryAfterFrame(i); }
      assert.equal(geometryChecked,true);
      break;
  }
  assert.ok(snapshot().rows.length>0);
}
