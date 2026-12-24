// Stage the original optional comparison apps in isolated build directories.
// Use the pinned JS workspace prepared by "silk task ui-packages".
import { cpSync, existsSync, realpathSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import silkStylesheets from '../packages/vite.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const output=join(root,'build/js-bench');
const source=resolve(process.argv[2]||join(root,'../modules/silk-ui/xbench'));
const workspace=join(output,'node_modules');
const require=createRequire(join(output,'package.json'));
const {build}=await import(pathToFileURL(require.resolve('vite')));
const {default:original}=await import(pathToFileURL(require.resolve('@silkui/vite')));
const copy=(from,to)=>cpSync(from,to,{recursive:true,
  filter:file=>!['node_modules','target','build','dist','dist-web','dist-silk'].includes(basename(file))});
const js=dirname(realpathSync(workspace));
const stage=join(output,'starter/js/examples/react-counter');
const dir=join(output,'xbench');
const web=join(dir,'apps/react/web');
mkdirSync(dir,{recursive:true});

for (const part of ['apps/react/web','apps/electron','assets','content','style'])
  copy(join(source,part),join(dir,part));
const react=join(js,'examples/react-counter');
copy(react,stage);
copy(join(js,'../assets/assets/fonts'),join(output,'starter/assets/assets/fonts'));
copy(join(source,'../modules/js/bench/electron'),join(output,'electron'));
if (existsSync(join(react,'dist'))) cpSync(join(react,'dist'),join(stage,'dist'),{recursive:true});

process.chdir(stage);
await build({configFile:'vite.web.config.js',logLevel:'warn'});
const test=join(js,'packages/vite/test/fixture');
// The upstream test verifies bundling only. Wrap its text in a box for
// live tree mounting, as both native trees reject bare text roots.
const conditional=join(output,'conditional-fixture');
copy(join(test,'conditional'),join(conditional,'conditional'));
mkdirSync(join(conditional,'src'),{recursive:true});
writeFileSync(join(conditional,'src/conditional.js'),readFileSync(join(test,'src/conditional.js'),'utf8')
  .replace('createText, mount','createBox, createText, mount')
  .replace('mount(createText(build))','mount(createBox({},createText(build)))'));
const outDir=join(output,'conditional');
await build({root:conditional,mode:'production',configFile:false,logLevel:'warn',
  plugins:[silk({entry:'src/conditional.js'}),silkStylesheets()],build:{outDir,emptyOutDir:true}});
if (!readFileSync(join(outDir,'app.js'),'utf8').includes('portable build')) throw Error('Wrong Vite condition');
writeFileSync(join(outDir,'check.script'),'wait --text "portable build"\n');

process.chdir(web);
process.env.SILK_PACKAGES=join(js,'packages');
const requested=process.argv.slice(3);
for (const scene of requested.length?requested:['feed-12','churn-12']) {
  if (!/^(feed|wall|stream|churn|canvas|chat|input)(-[1-9][0-9]*)?$/.test(scene)) throw Error('Invalid scene');
  process.env.VITE_XB_SCENE=scene;
  console.log('Building xbench',scene);
  await build({configFile:'vite.config.js',plugins:[silkStylesheets()],logLevel:'warn'});
  await build({configFile:'vite.web.config.js',logLevel:'warn'});
}
