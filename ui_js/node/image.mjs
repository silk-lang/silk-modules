import { SourceTextModule, SyntheticModule } from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { imageRequest } from './bridge.mjs';

// Cache only the entry module. Named UI packages and native Node modules
// keep the ordinary Node loader and their process-wide singleton identity.
export async function entryImage(url, requireHit) {
  const source = readFileSync(new URL(url));
  const resolve = name => {
    if (name==='@silkui/core' || name==='@silkui/core/globals' || /^(node|file|data):/.test(name)) return name;
    if (name.startsWith('.') || name.startsWith('/')) return new URL(name,url).href;
    const resolved = createRequire(url).resolve(name);
    return resolved===name ? name : pathToFileURL(resolved).href;
  };
  const options = {
    identifier:url,
    initializeImportMeta:meta=>{ meta.url=url; meta.resolve=resolve; },
    importModuleDynamically:name=>import(resolve(name)),
  };
  let module;
  const cachedData = imageRequest(119,source);
  if (cachedData.length) {
    try { module = new SourceTextModule(source.toString(),{ ...options,cachedData }); }
    catch (error) { if (error.code!=='ERR_VM_MODULE_CACHED_DATA_REJECTED') throw error; }
  }
  if (!module) {
    if (requireHit) throw new Error("Missing or stale image");
    module = new SourceTextModule(source.toString(),options);
    imageRequest(120,module.createCachedData());
  }
  await module.link(async name=>{
    const namespace = await import(resolve(name));
    const keys = Object.keys(namespace);
    return new SyntheticModule(keys,function() {
      for (const key of keys) this.setExport(key,namespace[key]);
    });
  });
  await module.evaluate();
}
