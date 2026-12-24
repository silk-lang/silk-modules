// Browser setup, measurements and tolerances from silk-ui/modules/tree/tests/chrome/stylesheets.mjs.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFileSync,writeFileSync,mkdirSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {execFileSync}=require('node:child_process');
const root=resolve(__dirname,'../../..');
const output=join(root,'build/js-bench/stylesheets');
const cases=require('./cases.json');
const fixtures=['plain','tailwind-small','tailwind-app'];
const read=file=>readFileSync(file,'utf8');
const baseline=read(join(__dirname,'baseline.css'));

function setup(row, css=globalThis.sheet) {
  document.documentElement.id = 'root';
  document.documentElement.className = row.root ?? '';
  if (document.head.querySelector('style')?.textContent !== css) {
    document.head.replaceChildren(Object.assign(document.createElement('style'), { textContent: css }));
  }
  document.body.id = 'body';
  const parent = Object.assign(document.createElement('div'), { id: 'parent', className: row.parent ?? '' });
  const lead = Object.assign(document.createElement('input'), {
    id: 'lead', type: 'checkbox', className: row.lead ?? '', checked: row.checked ?? false,
  });
  const subject = Object.assign(document.createElement(row.tag ?? 'div'), {
    id: 'subject', className: row.classes, disabled: row.disabled ?? false,
  });
  subject.dataset.state = row.open ? 'open' : 'closed';
  for (const id of ['one', 'two', 'three']) {
    const child = Object.assign(document.createElement('div'), { id, className: 'probe' });
    if (id === 'one' && row.childOpen) child.dataset.state = 'open';
    subject.append(child);
  }
  parent.append(lead, subject);
  document.body.replaceChildren(parent);
}

function measure() {
  const subject = document.getElementById('subject');
  const style = getComputedStyle(subject);
  const values = {};
  for (const key of ['display', 'flex-direction', 'flex-wrap']) values[key] = style.getPropertyValue(key);
  for (const key of ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'opacity', 'outline-width', 'outline-offset', 'flex-grow', 'flex-shrink']) {
    const value = style.getPropertyValue(key);
    values[key] = value === 'normal' ? (key === 'line-height' ? parseFloat(style.fontSize) : 0) : parseFloat(value);
  }
  for (const key of ['padding', 'margin', 'border']) {
    values[key] = ['top', 'right', 'bottom', 'left'].map(side => parseFloat(
      style.getPropertyValue(`${key}-${side}${key === 'border' ? '-width' : ''}`)));
  }
  values.radius = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(corner => parseFloat(style.getPropertyValue(`border-${corner}-radius`)));
  values.gap = ['row-gap', 'column-gap'].map(key => parseFloat(style.getPropertyValue(key)) || 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  for (const key of ['color', 'background-color', 'border-color']) {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = style.getPropertyValue(key);
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    values[key] = [r * a / 65025, g * a / 65025, b * a / 65025, a / 255];
  }
  const rects = ['subject', 'one', 'two', 'three'].map(id => {
    const box = document.getElementById(id).getBoundingClientRect();
    return [box.x, box.y, box.width, box.height];
  });
  return { values, rects };
}

async function capture(sheets) {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    const page=await browser.newPage({colorScheme:'light',reducedMotion:'no-preference',offline:true});
    await page.setContent('<!doctype html><html><head></head><body></body></html>');
    const session=await page.context().newCDPSession(page);
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    assert(await page.evaluate(()=>matchMedia('(hover: hover)').matches));
    const results=[];
    let sheet;
    let width=0;
    for (const row of cases) {
      if (width!==(row.width??640)) {
        width=row.width??640;
        await page.setViewportSize({width,height:600});
      }
      if (sheet!==row.fixture) {
        sheet=row.fixture;
        await page.evaluate(css=>globalThis.sheet=css,baseline+'\n'+sheets[sheet]);
      }
      await page.evaluate(setup,row);
      const {root:dom}=await session.send('DOM.getDocument',{depth:4});
      for (const [selector,active] of [['#subject',row.hover],['#parent',row.parentHover]]) {
        const {nodeId}=await session.send('DOM.querySelector',{nodeId:dom.nodeId,selector});
        await session.send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[
          ...(active?['hover']:[]),...(selector==='#subject'&&row.focus?['focus','focus-visible']:[])]});
      }
      results.push(await page.evaluate(measure));
    }
    const result={version:browser.version(),results};
    writeFileSync(join(output,'chromium.json'),JSON.stringify(result));
    return result;
  } finally { await browser.close(); }
}

function near(a,b,tolerance) {
  if (Array.isArray(a)) return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>near(v,b[i],tolerance));
  if (typeof a==='number') return Number.isFinite(b)&&Math.abs(a-b)<=tolerance;
  return a===b;
}
async function main() {
  const {compileStylesheet}=await import('../../packages/compiler/compiler.mjs');
  mkdirSync(output,{recursive:true});
  const sheets={},diagnostics=[];
  // The runtime has no platform font smoothing, draggable regions or
  // text-box trim. Vite retains these declarations for other consumers.
  const ignored=new Set(['font-smooth','app-region','text-box']);
  const aliases={'-webkit-font-smoothing':'font-smooth','-moz-osx-font-smoothing':'font-smooth','-webkit-app-region':'app-region'};
  const order=(a,b)=>a.feature.localeCompare(b.feature);
  for (const fixture of fixtures) {
    const source=read(join(root,'css/fixtures',fixture+'.css'));
    sheets[fixture]=source;
    const result=compileStylesheet(source);
    const counts=new Map(result.diagnostics.map(({count,feature})=>[feature,count]));
    const b=Buffer.from(result.bytes);
    function walk(at,end) {
      while (at<end) {
        const name=at+9, body=name+b.readUInt32LE(at+1), next=at+b.readUInt32LE(at+5);
        if (b[at]===10 || b[at]===11) {
          const key=b.toString('utf8',name,body);
          if (ignored.has(key)) counts.set(key,(counts.get(key)||0)+1);
        } else walk(body,next);
        at=next;
      }
    }
    walk(16,b.length);
    diagnostics.push([...counts].map(([feature,count])=>({feature,count})).sort(order));
  }
  assert.deepEqual(diagnostics,require('./diagnostics.json').map(rows=>{
    const counts=new Map();
    for (const row of rows) {
      const feature=aliases[row.feature] || row.feature.trimEnd();
      counts.set(feature,(counts.get(feature)||0)+row.count);
    }
    return [...counts].map(([feature,count])=>({feature,count})).sort(order);
  }));
  writeFileSync(join(output,'diagnostics.json'),JSON.stringify(diagnostics));
  const reference=process.argv.includes('--reuse')?JSON.parse(read(join(output,'chromium.json'))):await capture(sheets);
  if (process.argv.includes('--capture')) return;
  const binary=process.env.PARITY_BINARY||join(__dirname,'../.silk-cache/out/ui-stylesheet-parity');
  const native=JSON.parse(execFileSync(resolve(binary),{cwd:root,encoding:'utf8',maxBuffer:64000000}));
  assert.equal(native.cases.length,cases.length);
  const failures=[];
  for (const [i,row] of cases.entries()) {
    const actual=reference.results[i];
    const expected=native.cases[i];
    for (const [key,value] of Object.entries(actual.values)) {
      if (!near(value,expected.values[key],key.includes('color') ? 2/255 : 0.02))
        failures.push({...row,property:key,native:expected.values[key],chrome:value});
    }
    if (!near(actual.rects,expected.rects,0.05)) failures.push({...row,property:'rects',native:expected.rects,chrome:actual.rects});
  }
  const report={chromium:reference.version,cases:cases.length,diagnostics,failures};
  writeFileSync(process.env.PARITY_REPORT||join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  for(const failure of failures.slice(0,8)) console.error(JSON.stringify(failure));
  console.log(cases.length,'stylesheet cases,',failures.length,'differences,',diagnostics.map(d=>d.length).join('/'),'diagnostic categories');
  if (failures.length) process.exitCode=1;
}
main().catch(e=>{ console.error(e); process.exitCode=1; });
