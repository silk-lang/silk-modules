// Adapt already bundled @silkui/core/globals apps for a real browser.
// Rolldown resolves identifiers lexically, so local variables, property
// names, strings and comments are unaffected. No changes to the Vite tree.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const names = `document window self top parent frames location history navigation
  navigator customElements screen addEventListener removeEventListener dispatchEvent
  innerWidth innerHeight outerWidth outerHeight getComputedStyle getSelection
  Node Element HTMLElement SVGElement Text Comment DocumentFragment Document
  HTMLInputElement HTMLTextAreaElement HTMLSelectElement HTMLCanvasElement
  HTMLImageElement HTMLButtonElement HTMLAnchorElement HTMLFormElement HTMLLabelElement
  HTMLFieldSetElement HTMLDivElement HTMLSpanElement HTMLTableElement HTMLMeterElement
  HTMLOptionElement HTMLDialogElement HTMLScriptElement HTMLOutputElement
  Event EventTarget CustomEvent PointerEvent KeyboardEvent MouseEvent InputEvent
  MutationObserver ResizeObserver IntersectionObserver CSS CSSStyleDeclaration
  CSSStyleSheet Selection Range StaticRange DOMRect DOMRectReadOnly DOMParser
  XMLSerializer Image Option ValidityState`.split(/\s+/);

const define = Object.fromEntries(names.map(name => [name,'__silkPage.' + name]));
define.globalThis = '__silkPage';

export async function adaptPage(entry) {
  const file = resolve(entry);
  const local = createRequire(file);
  const {transform} = await import(pathToFileURL(local.resolve('rolldown/experimental')));
  const result = await transform(file,readFileSync(file,'utf8'),{define});
  if (result.errors.length) throw new Error(result.errors.map(e => e.message).join('\n'));
  // The host and the browser remain in the original global environment.
  // Only @silkui/core and app references go through the page object.
  return 'const __silkPage = globalThis.__ui.pageGlobals();\n' + result.code;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [entry,output] = process.argv.slice(2);
  if (!entry || !output) throw new Error('Usage: node page-globals.mjs app.js browser-app.js');
  writeFileSync(output,await adaptPage(entry));
}
