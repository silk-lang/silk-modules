// Replay the upstream tests against the Silk core and its sheet protocol.
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { cssHost } from "../web/browser/style.mjs";

globalThis.__silkUI = cssHost({});
registerHooks({
  resolve(name,context,next) {
    if (name === "../src/index.js") {
      return {shortCircuit:true,url:new URL("../core.js",import.meta.url).href};
    }
    return next(name,context);
  }
});
const tests = resolve(process.argv[2] ?? "../modules","silk-ui/modules/js/packages/core/test");
await import(pathToFileURL(resolve(tests,"stylesheets.test.js")).href);
