#!/usr/bin/env node
// Run the unmodified React xbench driver with a Silk X11 host, a Silk
// headless host or Electron. Preserve the upstream XB lines for the runner.
import {spawn} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {startDisplay} from './x11.mjs';
import {existsSync} from 'node:fs';

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'../..');
const apps=join(root,'build/js-bench/xbench/apps');
const windowDir=join(root,'ui_js/node/window');
const [host='silk',scene='feed-12']=process.argv.slice(2);
if (!['silk','headless','electron'].includes(host) || !/^(feed|wall|stream|churn|canvas|chat|input)(-[1-9][0-9]*)?$/.test(scene))
  throw Error('Expected [silk|headless|electron] [scene]');
const electron=host==='electron';
const headless=host==='headless';
const dist=process.env.ELECTRON_DIST ? resolve(process.env.ELECTRON_DIST) : join(apps,'electron/node_modules/electron/dist');
const command=electron ? join(dist,'electron') : headless ?
  join(here,'.silk-cache/out/ui-js-bench-frames') : join(windowDir,'.silk-cache/out/window');
const bundle=join(apps,'react/web/dist-silk',scene,'app.js');
const args=electron ? [join(apps,'electron')] : headless ? [bundle,'--xbench'] : [bundle];
if (!existsSync(command)) throw Error('Missing '+command);
if (!existsSync(electron ? join(apps,'react/web/dist-web',scene,'index.html') : bundle)) throw Error('Build the scene first');
const display=headless ? null : await startDisplay();
try {
  const child=spawn(command,args,{cwd:headless ? here : windowDir,
    env:{...process.env,XB_SCENE:scene},detached:true,stdio:['ignore','pipe','pipe']});
  let paint=false,done=false,drives=0,current,error;
  const stop=()=>{try { process.kill(-child.pid,'SIGTERM'); } catch {}};
  const timer=setTimeout(()=>{error='Trial timed out';stop();},Number(process.env.XB_TIMEOUT_MS || 180000));
  for (const stream of [child.stdout,child.stderr]) {
    const lines=createInterface({input:stream});
    lines.on('line',line=>{
      if (!line.startsWith('XB ')) {
        if (!electron || process.env.XB_VERBOSE) console.error(line.slice(0,600));
        if (/^(Uncaught|TypeError:|Error:)/.test(line)) { error=line.slice(0,200); stop(); }
        return;
      }
      console.log(line);
      const [,op,label,count]=line.split(' ');
      if (op==='first-paint') paint=true;
      if (op==='begin') current=label;
      if (op==='end') {
        if (current!==label || !(Number(count)>0)) error='Invalid driver count';
        current=undefined;
        drives++;
      }
      if (line==='XB done') {
        done=true;
        if (host==='silk') stop();
      }
    });
  }
  const status=await new Promise((ok,fail)=>{ child.on('close',ok); child.on('error',fail); }).finally(()=>clearTimeout(timer));
  if (error || !paint || !done || !drives || current || (host!=='silk' && status!==0))
    throw Error(error || 'Incomplete '+host+' trial, status '+status);
} finally {display?.kill();}
