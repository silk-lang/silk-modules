// Reuse the pinned dependencies installed by silk task ui-packages. Copy the
// application sources to isolated build output so Vite can resolve modules.
import { cpSync, existsSync, mkdirSync, lstatSync, readlinkSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import silkStylesheets from '../packages/vite.mjs';
const src = dirname(fileURLToPath(import.meta.url));
const dir = resolve(src,'../../build/js-bench');
const modules = resolve(process.argv[2] || join(src,'node_modules'));
if (!existsSync(join(modules,'vite'))) throw new Error('Pass the JS workspace node_modules path');
mkdirSync(dir,{recursive:true});
for (const item of ['app','npm-check.mjs','package.json','vite.original.config.js','vite.web.config.js']) cpSync(join(src,item),join(dir,item),{recursive:true});
const link = join(dir,'node_modules');
const current=lstatSync(link,{throwIfNoEntry:false});
if (!current) symlinkSync(modules,link,'dir');
else if (!current.isSymbolicLink() || resolve(dir,readlinkSync(link))!==modules)
  throw new Error('Existing '+link+' does not point to '+modules);
if (process.argv[3]) {
  const shells=resolve(process.argv[3]);
  for (const app of ['electron','tauri'])
    cpSync(join(shells,app),join(dir,app),{recursive:true,
      filter:file=>!['node_modules','target','build'].includes(basename(file))});
}
process.chdir(dir);
const require = createRequire(join(dir,'package.json'));
const { build } = await import(pathToFileURL(require.resolve('vite')));
await build({configFile:'vite.original.config.js',plugins:[silkStylesheets()]});
await build({configFile:'vite.web.config.js'});
