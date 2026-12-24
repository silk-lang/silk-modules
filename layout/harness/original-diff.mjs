// Compares complete schema-4 output with the original Silk harness. The spec
// and browser runs only check the fields a fixture lists; this run checks
// every source, box, fragment and text record the two executables print.
import {spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const TOLERANCE=0.02;

function difference(a,b,path,out) {
  if (typeof a==='number'&&typeof b==='number') {
    if (!(Math.abs(a-b)<=TOLERANCE)) out.push(path);
    return;
  }
  if (a===null||b===null||typeof a!=='object'||typeof b!=='object') {
    if (a!==b) out.push(path);
    return;
  }
  if (Array.isArray(a)!==Array.isArray(b)) {out.push(path);return;}
  if (Array.isArray(a)) {
    if (a.length!==b.length) out.push(path+'.length');
    for (let i=0;i<Math.min(a.length,b.length);i++) difference(a[i],b[i],path+'[]',out);
    return;
  }
  for (const key of new Set([...Object.keys(a),...Object.keys(b)])) {
    if (!(key in a)||!(key in b)) out.push(path+'.'+key);
    else difference(a[key],b[key],path+'.'+key,out);
  }
}

function run(cli,input) {
  const p=spawnSync(cli,[],{input:JSON.stringify(input),encoding:'utf8',maxBuffer:256*1024*1024});
  if (p.error) throw p.error;
  return {status:p.status??-1,out:p.stdout};
}

export function originalDiff({cli,original,root,only,json,strict}) {
  const sections=['sources','boxes','fragments','texts','viewportOverflow'];
  const matched=Object.fromEntries(sections.map(s=>[s,0]));
  const fields=new Map();
  const failures=[];
  let total=0,identical=0,status=0;
  for (const dir of ['spec','chrome']) for (const file of readdirSync(join(root,dir)).sort()) {
    if (!file.endsWith('.json')||!file.includes(only)) continue;
    const name=dir+'/'+file.slice(0,-5);
    const input=JSON.parse(readFileSync(join(root,dir,file),'utf8')).input;
    const a=run(original,input),b=run(cli,input);
    total++;
    if (a.status!==0||b.status!==0) {
      if (a.status===b.status) {identical++;for (const s of sections) matched[s]++;}
      else {status++;failures.push({name,originalStatus:a.status,silkStatus:b.status});}
      continue;
    }
    const expected=JSON.parse(a.out),actual=JSON.parse(b.out);
    const all=[];
    for (const s of sections) {
      const out=[];
      difference(expected[s],actual[s],s,out);
      if (!out.length) matched[s]++;
      all.push(...out);
    }
    if (!all.length) {identical++;continue;}
    const unique=[...new Set(all)];
    for (const f of unique) fields.set(f,(fields.get(f)||0)+1);
    failures.push({name,fields:unique});
  }
  if (!total) throw Error('No fixtures matched');
  console.log(`fixtures ${total} identical ${identical} status ${status}`);
  for (const s of sections) console.log(`${s} ${matched[s]}`);
  const ranked=[...fields].sort((x,y)=>y[1]-x[1]);
  for (const [f,n] of ranked.slice(0,json?0:15)) console.log(String(n).padStart(6),f);
  if (json) writeFileSync(json,JSON.stringify({total,identical,status,matched,fields:Object.fromEntries(ranked),failures},null,1)+'\n');
  if (strict&&identical!==total) process.exitCode=1;
}
