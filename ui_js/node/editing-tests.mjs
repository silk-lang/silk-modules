// Replay the same WPT-derived commands and style oracle as the upstream core
// suite. The native harness only needs to remember the selection endpoints.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { cssHost } from "../web/browser/style.mjs";
import { createEditing } from "../web/browser/editing.mjs";
import { createHTML } from "../web/browser/html.mjs";

const dir = resolve(process.argv[2] ?? "../modules","silk-ui/modules/js/packages/core/test");
const upstream = name => import(pathToFileURL(resolve(dir,name)).href);
const { installMock } = await upstream("mock.js");
const { computed } = await upstream("wpt-editing/style.js");
const { runAll } = await upstream("wpt-editing/run.js");
const known = JSON.parse(readFileSync(resolve(dir,"wpt-editing/known-failures.json")));
const css = cssHost({});
globalThis.innerWidth = 1024;
globalThis.innerHeight = 768;
globalThis.__silkUI = (op,...args) => {
  if (op === 112) return computed(args[0],args[1]);
  if (op === 106) return args[1].startsWith("[") ? args[0].hasAttribute(args[1].slice(1,-1)) : args[0].localName === args[1];
  return css(op,...args);
};
function installFactories(native) {
  native.createEditing = createEditing;
  native.createHTML = createHTML;
}
registerHooks({
  resolve(name,context,next) {
    if (name === "@silkui/core" || name === "../src/index.js") {
      installFactories(globalThis.__ui);
      return {url:new URL("../core.js",import.meta.url).href,shortCircuit:true};
    }
    return next(name,context);
  }
});
if (process.argv[3] === "--commands") await upstream("editing.test.js");
else await matrix();

async function matrix() {
  const { native } = installMock();
  installFactories(native);
  let numbers = [], ends = null;
  native.geometry = index => numbers[index] ?? 0;
  native.selection = () => {
    numbers = ends ? [...ends,...ends] : [];
    return ends ? 1 : 0;
  };
  native.setSelection = (a,i,b,j) => {
    ends = a ? [a,i,b,j] : null;
    return 1;
  };
  const { mount, getSelection } = await import("../core.js");
  await import("../globals.js");
  const container = document.createElement("div");
  document.body.appendChild(container);
  mount(document.documentElement);
  const results = await runAll({ document, getSelection, container },process.argv[3]);
  let failed = 0, fixed = 0, expectedFailures = 0, total = 0;
  for (const [file,list] of Object.entries(results)) {
    const expected = new Set(known[file] ?? []);
    list.forEach((result,index) => {
      total++;
      if (result.differences.length && !expected.has(index)) {
        if (++failed <= 5) console.error(file,index,result.testCase[0],result.differences);
      } else if (result.differences.length) expectedFailures++;
      else if (expected.has(index)) fixed++;
    });
  }
  console.log({total,expectedFailures,fixed,failed});
  assert.ok(total > 0);
  assert.equal(failed,0,"new editing failures");
}
