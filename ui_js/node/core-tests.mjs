// Replay the upstream core tests with Silk declaration and markup adapters.
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { cssHost } from "../web/browser/style.mjs";

import {createHTML} from "../web/browser/html.mjs";
const style = cssHost({});
globalThis.__silkUI = (op,...args) => op === "html" ? () => createHTML : style(op,...args);
registerHooks({
  resolve(name,context,next) {
    if (name === "../src/url.js") return {shortCircuit:true,url:"node:url"};
    if (name === "../src/globals.js") return {shortCircuit:true,url:new URL("./window/globals.mjs",import.meta.url).href};
    if (name === "../src/index.js" || name === "@silkui/core") {
      return {shortCircuit:true,url:new URL("../core.js",import.meta.url).href};
    }
    return next(name,context);
  }
});
const tests = resolve(process.argv[2] ?? "../modules","silk-ui/modules/js/packages/core/test");
await import(pathToFileURL(resolve(tests,(process.argv[3] ?? "ui")+".test.js")).href);
