# Running the npm workspaces on the Vel host

Run these commands from the Vel modules checkout on Linux. Use the
[patched Vel compiler](../../README.md), Node 24, npm, Git, tar and
a checkout of [the upstream modules](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js)
that contains revision `f87d615`.

```sh
vel task ui-packages ../modules
vel task ui-packages ../modules upstream
```

The first invocation extracts only the pinned JS workspace and font
fixtures to `build/ui-packages/<revision>`, installs the locked dependencies
with lifecycle scripts disabled and builds eight Vite bundles. It runs
the following checks with the [Vel Node host](../node/) on Direct and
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

Use `prepare` as the second argument to repeat the install and build.
The `upstream` mode runs the workspace's own package tests in the
extracted checkout. Those use upstream JS fixtures and test doubles.
The Vel integration checks run the actual bundled application code in a
Node process connected over binary pipes to the Vel tree.

The upstream tooling and JavaScript packages are reused from their
pinned source. They include the original CSS compiler Wasm binary for
Vite and emit SILKCSS v9 sidecars. The current native Vel host handles
inline styles and the JS tree protocol. Full sidecar loading, DOM editing
parity, the Vite reload server and Three.js GPU runtime remain open.
The headless checks cover tree state and event delivery. Pixel parity needs separate validation.
