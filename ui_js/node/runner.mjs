import { registerHooks } from 'node:module';
import { watchFile, existsSync, openSync, readFileSync, readSync, closeSync } from 'node:fs';
import { pathToFileURL,fileURLToPath } from 'node:url';
import { install, frame, snapshot, testId } from './bridge.mjs';
import { installWebViews } from './webviews.mjs';

const [entry,...args] = process.argv.slice(2);
const url = pathToFileURL(entry).href;
process.argv.splice(1,2,fileURLToPath(url));
if (process.env.SILK_UI_HEADLESS && !args.includes('--headless') && !args.includes('--verify'))
  args.push('--headless',process.env.SILK_UI_HEADLESS);
if (args.includes('--require-image') && !args.includes('--image'))
  throw new TypeError('--require-image needs --image');
if (args.includes('--image')) {
  const path = args[args.indexOf('--image')+1];
  if (!path) throw new TypeError('Expected an image path');
  let fd;
  try {
    fd = openSync(path,'r');
    const prefix = Buffer.alloc(8);
    if (readSync(fd,prefix)!==0 && prefix.toString()!=='SILKUIBI')
      throw new Error('Refusing to overwrite an unrelated file '+path);
  } catch (error) {
    if (error.code!=='ENOENT') throw error;
  } finally { if (fd!==undefined) closeSync(fd); }
}

registerHooks({
  resolve(name,context,next) {
    if (name==='@silkui/core/globals' && !args.includes('--npm-core'))
      return {url:new URL('./window/globals.mjs',import.meta.url).href,shortCircuit:true};
    return next(name,context);
  },
  load(specifier,context,next) {
    if (specifier===url) return {
      format:'module',source:readFileSync(new URL(specifier)),shortCircuit:true,
    };
    return next(specifier,context);
  }
});
const desktop=globalThis.__desktopAdapter;
install({threaded:args.includes('--native-async'),manual:!!desktop || args.includes('--headless') || args.includes('--verify')});
globalThis.innerWidth = 1040;
globalThis.innerHeight = 720;
await import('./prelude.js');
await installWebViews(__ui,args.includes('--chromium-webviews'));
if (!args.includes('--npm-core')) __ui.defineModule('@silkui/core',readFileSync(new URL('../core.js',import.meta.url),'utf8'));
desktop?.install();
// Reserve a separate ID for the build-time sheet. The core assigns
// nonnegative IDs to live sheets created by application code.
const sidecar=new URL(url);
if (sidecar.pathname.endsWith('.js')) {
  sidecar.pathname=sidecar.pathname.slice(0,-3)+'.vcs';
  if (existsSync(sidecar)) __ui.styleSheet(1,-1,readFileSync(sidecar));
}
// Read the stamp before importing the bundle. A completed rebuild
// restarts both the realm and its Vel tree in the supervising launcher.
if (args.includes('--watch')) {
  const stamp=entry+'.stamp';
  const version=readFileSync(stamp,'utf8');
  watchFile(stamp,{interval:200},()=>{
    if (existsSync(stamp) && readFileSync(stamp,'utf8')!==version) process.exit(75);
  });
}
// A failing entry must be visible to the command line.
process.removeListener('uncaughtException', __ui.report);
if (args.includes('--port')) process.env.SILK_TEST_PORT=args[args.indexOf('--port')+1];
if (args.includes('--image')) {
  const { entryImage } = await import('./image.mjs');
  await entryImage(url,args.includes('--require-image'));
} else await import(url);
__ui.flush();
desktop?.poll();

if (args.includes('--headless')) {
  const script = readFileSync(args[args.indexOf('--headless')+1],'utf8');
  for (const line of script.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const [,op,value] = /^(wait --text|click --test-id|click --text) (.*)$/.exec(line) ?? [];
    if (!op) throw new Error("Unknown headless command " + line);
    const text = value.startsWith('"') ? JSON.parse(value) : value;
    if (op==='wait --text') {
      let i=0;
      while (!snapshot().rows.some(row=>row[1]===text)) {
        if (++i>=60) throw new Error("Missing UI text "+text);
        await new Promise(resolve=>setTimeout(resolve,16));
        frame();
      }
      console.log(text);
    } else {
      const id=op==='click --test-id' ? testId(text) : snapshot().rows.find(row=>row[1]===text)?.[0];
      if (id===undefined) throw new Error('Missing click target '+text);
      __ui.dispatch(2,id,320,180);
      await Promise.resolve();
      frame();
      desktop?.poll();
    }
  }
}
if (args.includes('--verify')) await (await import('./verify.mjs')).verify(entry);

if (desktop && !args.includes('--headless')) await desktop.run();
// A completed headless script owns the process lifetime. Framework
// schedulers may otherwise keep an idle timer or MessagePort alive.
if (args.includes('--headless')) {
  __ui.flush();
  process.exit(process.exitCode ?? 0);
}
