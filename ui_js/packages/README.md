# Running the npm workspaces on the Silk host

Run these commands from the Silk modules checkout on Linux. Use the
[patched Silk compiler](../../README.md), Node 24, npm, Git, tar and
a checkout of [the upstream modules](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js)
that contains revision `f87d615`.

```sh
silk task ui-packages ../modules
silk task ui-packages ../modules upstream
```

The first invocation extracts only the pinned JS workspace and font
fixtures to `build/ui-packages/<revision>`, installs the locked dependencies
with lifecycle scripts disabled and builds eight workspace bundles and four starter bundles. It runs
the following checks with the [Silk Node host](../node/) on Direct and
LLVM at `-O3` with allocation checking enabled.

| Application | Check |
|---|---|
| Plain counter | Two clicks including plural labels |
| React and Foldkit counters | Wait for the first label, click by test ID and observe the update |
| Browser globals | Document body and initial keyboard state |
| Text showcase | The nested italic title appears |
| Effect UI | The component tree reaches the signal card |
| ProseMirror | Both initial paragraphs reach the tree |
| Three.js | Bundle generation only |
| JS, React and Foldkit [starters](../app/) | Two clicks by text with updates |
| Native primes | JS calls to Silk, division errors, BigInt, threaded sieve |
| Watch mode | Bundle replacement and realm restart |
| Dev server | [Hot replacement with kept state, full reload](../app/dev-test.mjs) |
| Original plugin | React counter with its SILKCSS `app.sheet` |

Use `prepare` as the second argument to repeat the install and build.
The `upstream` mode runs the workspace's own package tests in the
extracted checkout. Those use upstream JS fixtures and test doubles.
The Silk integration checks run the actual bundled application code in a
Node process connected over binary pipes to the Silk tree.

[The Silk Vite plugin](vite.mjs) runs after Vite emits CSS. It uses
the installed original Silk plugin's asset resolver and reporting functions,
then replaces the CSS with an `app.vcs` sheet produced by the
[Silk Wasm compiler](compiler/). This avoids a second compilation in the
original plugin's final hook. A project built with the original plugin
alone still runs: the host converts its `app.sheet` (SILKCSS v8 or v9) to
VCS1 once when it loads the bundle, and converts the sheets the development
server sends the same way.

The pinned JavaScript tooling still contains the original compiler
for upstream tests. The production integration uses VCS1. DOM editing
and the Three.js GPU runtime remain open.
The headless checks cover tree state and event delivery. Pixel parity
needs separate validation.

## Embedded engine

After building the pinned bundles with `silk task ui-packages ../modules`,
run the standalone SilkJS integration checks from the checkout root.

```sh
sh ui_js/packages/embedded/check.sh direct
sh ui_js/packages/embedded/check.sh llvm
```

These checks run the unmodified Vite bundles in the Silk host. They cover
React and Foldkit clicks, animation frames and theme changes, browser APIs
and wheel scrolling, ProseMirror selection, editing and IME composition,
and the Effect UI counter, dialog and live regions. The host adapts the
numeric npm protocol to the retained tree and shapes editor text with the
Noto Sans and MPLUS fixtures. The document geometry adapter targets the
single-line paragraph runs in these fixtures. It does not cover line
wrapping, bidi selections, live SVG raster output or window rendering.
