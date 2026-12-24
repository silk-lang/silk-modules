// Port of silk-ui/src/task_browser_text.original over the original Chromium observer.
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { withPage } = require('../../../gpu/task_browser/runner.cjs');

const root = path.resolve(__dirname, '../../..');
const cli = path.resolve(process.argv[2] || '.silk-cache/out/ui-text-cli');
const cases = require('./cases.json');
const observer = readFileSync(path.join(__dirname, 'observe.js'), 'utf8');

function input(test) {
  const fonts = test.fonts.map(font => {
    const file = path.basename(font.path);
    const dir = /NotoSans-(Bold|Italic)/.test(file) ? 'silkui/browser/text' : 'fonts/fixtures';
    const name = dir+'/'+file;
    return {...font, path:name, data:readFileSync(path.resolve(root,name)).toString('base64')};
  });
  const commands = fonts.map(f => 'font '+f.path);
  for (const name of test.fallbacks || []) commands.push('fallback '+name);
  for (const style of test.styles) {
    commands.push(['style',Math.round(style.size*100),style.weight,style.style,style.families.join('|')].join(' '));
  }
  const b = test.block;
  commands.push(['block',Math.round(b.width*100),b.direction || 'ltr',b.align || 'start',
    b.lineHeight == null ? 'normal' : Math.round(b.lineHeight*100),b.whiteSpace || 'collapse',0].join(' '));
  function content(nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') commands.push('text '+encodeURIComponent(node));
      else {
        commands.push('open '+node.style+(node.bidi ? ' '+node.bidi+' '+node.direction : ''));
        content(node.content);
        commands.push('close');
      }
    }
  }
  content(test.content);
  commands.push('close');
  const result = execFileSync(cli, {cwd:root,input:commands.join('\n')+'\n',encoding:'utf8'});
  return {test, fonts, fragments:JSON.parse(result).texts};
}

withPage({}, async page => {
  await page.setContent('<!DOCTYPE html><body></body>');
  await page.addScriptTag({content:observer});
  let casesRun = 0, fragments = 0, maxInline = 0, maxBlock = 0;
  const failures = [];
  for (const test of cases) {
    if (process.argv[3] && process.argv[3] !== test.name) continue;
    const task = input(test);
    const measured = await page.evaluate(({test,fonts,fragments}) => observe(test,fonts,fragments,true),task);
    if (measured.length !== task.fragments.length) throw Error('Missing observations for '+test.name);
    casesRun++;
    for (const [i, seen] of measured.entries()) {
      if (/^\p{White_Space}*$/u.test(seen.text)) continue;
      const expected = task.fragments[i];
      fragments++;
      const delta = k => Math.abs(seen[k]-expected[k]);
      const inline = Math.max(delta('x'),delta('width'));
      const block = Math.max(delta('y'),delta('height'));
      if (seen.missing || !Number.isFinite(inline+block) || inline>0.1 || block>0.5) {
        failures.push({case:test.name,index:i,expected,seen});
      }
      maxInline = Math.max(maxInline,inline);
      maxBlock = Math.max(maxBlock,block);
    }
  }
  if (!casesRun || !fragments) throw Error('No matching Chromium text fixtures');
  console.log(JSON.stringify({cases:casesRun,fragments,maxInline,maxBlock,failures:failures.length}));
  if (failures.length) {
    console.error(JSON.stringify(failures.slice(0,5)));
    throw Error('Chromium text tolerance exceeded');
  }
}).catch(error => {console.error(error);process.exitCode=1;});
