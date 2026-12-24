// Add alongside @silkui/vite. Consume CSS after Vite emits it, before
// the upstream plugin's post-order SILKCSS compiler runs.
import { createRequire } from 'node:module';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileStylesheet } from './compiler/compiler.mjs';

export default function silkStylesheets({strict = false} = {}) {
  let config, reportDropped, standardize, fontAssetResolver, emitted;
  return {
    name: 'silk:stylesheets',
    apply: 'build',
    enforce: 'post',
    async configResolved(resolved) {
      config = resolved;
      // Use the same asset resolution and diagnostics as the installed
      // version of @silkui/vite. Avoid loading a second Vite instance.
      const require = createRequire(resolve(config.root,'package.json'));
      const entry = pathToFileURL(require.resolve('@silkui/vite'));
      ({reportDropped, standardize} = await import(new URL('./report.js',entry)));
      ({fontAssetResolver} = await import(new URL('./font-assets.js',entry)));
    },
    generateBundle(options, output) {
      const sheets = Object.values(output).filter(x=>x.type==='asset' && x.fileName.endsWith('.css'));
      emitted = sheets.length>0;
      if (!emitted) return;
      const css = sheets.map(x=>typeof x.source==='string' ? x.source : new TextDecoder().decode(x.source)).join('\n');
      let compiled;
      try {
        compiled = compileStylesheet(standardize(css), {strict, resolveUrl:fontAssetResolver(config,sheets,output)});
      } catch (error) {
        if (error.diagnostics) reportDropped(message=>this.warn(message), error.diagnostics);
        throw error;
      }
      reportDropped(message=>this.warn(message),compiled.diagnostics);
      for (const sheet of sheets) {
        delete output[sheet.fileName];
        delete output[sheet.fileName+'.map'];
      }
      this.emitFile({type:'asset',fileName:'app.vcs',source:compiled.bytes});
    },
    writeBundle() {
      if (!emitted) rmSync(resolve(config.root,config.build.outDir,'app.vcs'), {force:true});
    },
  };
}
