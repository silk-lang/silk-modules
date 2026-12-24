const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const types = ['pointerdown','pointerup','click','pointermove','pointerenter','pointerleave','wheel','keydown','keyup','focus','blur','input','scroll'];
function pageCase(test) {
  const { nodes, boxes } = test;
  test.rects = {};
  test.scroll = {};
  function element(i) {
    const [id,style,_,mask,tab] = nodes[i];
    test.rects[id] = boxes[i].slice(0,4).map(n=>n/1024);
    test.scroll[id] = boxes[i].slice(4).map(n=>n/1024);
    const listen = types.filter((_,k)=>mask & (1<<k)).join(' ');
    let result = '<div id="'+id+'" style="'+style+'"';
    if (listen) result+=' data-listen="'+listen+'"';
    if (tab) result+=' tabindex="0"';
    result+='>';
    for (let j=i+1;j<nodes.length;j++) if (nodes[j][2]===i) result+=element(j);
    return result+'</div>';
  }
  test.html = element(0);
  test.events = test.events.map(([type,target,current])=>types[type]+':'+nodes[target][0]+'>'+nodes[current][0]);
  return test;
}
async function run() {
  const cases=execFileSync(process.argv[2],[],{encoding:'utf8'}).trim().split('\n').map(line=>pageCase(JSON.parse(line)));
  if (cases.length!==7) throw new Error('incomplete Silk fixture output');
  const source=readFileSync(__dirname+'/parity.js','utf8');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    for (const test of cases) {
      const page=await browser.newPage({viewport:{width:400,height:300}});
      await page.setContent('<!doctype html><title>Tree parity</title><body>');
      await page.evaluate('window.parity='+source);
      await page.evaluate(t=>window.parity.setup(t),test);
      for (const [op,x,y,dy] of test.inputs) {
        if (op===0 || op===2) await page.mouse.move(x,y);
        if (op===1) await page.mouse.down();
        if (op===2) await page.mouse.up();
        if (op===3) await page.mouse.click(x,y);
        if (op===4) {
          const n=await page.evaluate(()=>window.parityLog.length);
          await page.mouse.wheel(0,dy);
          await page.waitForFunction(count=>window.parityLog.length>=count+2,n,{timeout:1500}).catch(()=>{});
        }
        if (op===5) await page.keyboard.press('Tab');
      }
      const result=await page.evaluate(t=>window.parity.finish(t,0.01),test);
      console.log(result.name, JSON.stringify(result.differences));
      if (result.differences.length) process.exitCode=1;
      await page.close();
    }
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
