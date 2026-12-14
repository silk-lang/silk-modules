// Bundle the upstream starter applications in an isolated copy. The native
// example uses the original Vite glue and the same qualified function IDs.
import { existsSync, realpathSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [bundle,work,revision,checkout] = process.argv.slice(2);
const archiveDir = mkdtempSync(join(work,'starters-'));
try {
  const archive = join(archiveDir,'source.tar');
  execFileSync('git',['-C',resolve(checkout),'archive','-o',archive,revision+':silk-ui/modules','silkui/examples']);
  execFileSync('tar',['-xf',archive],{cwd:work});
} finally { rmSync(archiveDir,{recursive:true}); }
const examples=realpathSync(join(work,'silkui/examples'));
const modules=join(examples,'node_modules');
if (!existsSync(modules)) symlinkSync(join(work,'js/node_modules'),modules,'dir');
const {describeFunction,declarations}=await import(pathToFileURL(join(work,'js/packages/vite/src/natives.js')));
const root=join(examples,'native');
const dir=join(root,'.silk/natives');
mkdirSync(join(dir,'types/silk'),{recursive:true});
const functions=[
  ['isPrime','n: u32','bool'],
  ['countPrimes','limit: u32','u32'],
  ['fib','n: u32','u64'],
  ['greet','name: string','String'],
  ['divide','a: i32, b: i32','i32 ! DivisionByZero'],
].map(([name,args,type])=>describeFunction('math',{name,signature:'pub fn '+name+'('+args+') -> '+type},
  args.split(', ').map(signature=>({name:signature.split(':')[0],signature}))));
const math={module:'math',file:join(root,'silk/math.silk'),functions};
writeFileSync(join(dir,'natives.json'),JSON.stringify({version:1,root,modules:[math]}));
writeFileSync(join(dir,'types/silk/math.d.silk.ts'),declarations(math));
for (const name of ['js','react','foldkit','native'])
  execFileSync(process.execPath,[bundle],{cwd:join(examples,name),stdio:'inherit'});
