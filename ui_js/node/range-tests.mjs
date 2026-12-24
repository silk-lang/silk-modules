// Run the original WPT-derived matrix against this checkout's JS adapter.
// The fixture uses no native geometry. Leave all native calls disconnected.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const cases = resolve(process.argv[2] ?? "../modules", "silk-ui/modules/js/packages/core/test/ranges");
const { run } = await import(pathToFileURL(resolve(cases,"cases.js")).href);
const expected = JSON.parse(gunzipSync(readFileSync(resolve(cases,"chromium.json.gz"))));
const noop = () => {};
globalThis.__ui = { create:noop, append:noop, insertBefore:noop, remove:noop, setText:noop, root:noop };
globalThis.__silkUI = noop;
const core = await import("../core.js");
const actual = await run({
  element: () => core.createBox(),
  text: data => core.createText(data),
  fragment: () => core.createDocumentFragment(),
  range: () => core.createRange(),
  mount: node => core.mount(node),
  reset: noop,
  pause: () => Promise.resolve(),
});
for (const key of Object.keys(expected)) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual[key])),expected[key],key);
}
assert.equal(Object.keys(actual).length,Object.keys(expected).length);
console.log("Matched Chromium for " + actual.pairs + " boundary pairs over " + actual.nodeCount + " nodes.");
