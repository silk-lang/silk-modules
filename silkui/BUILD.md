# Building a UI host

Use the repository root as the `modules` dependency in the app manifest. The root package exports the generator as `uiBuildHost`, the CSS publisher as `uiBuildStyles`, the process supervisor as `uiBuildProcess` and the release file copier as `uiShip`.

1. Create a plan with `uiBuildHost.Plan.make(title)`. Set `application` to the app's adapter module. The default opens a Node window. Loom can also target Canvas or DOM.
2. Run `uiBuildStyles.emit(a,root,files,host,dom,extra)` on the ordered CSS inputs. Use an empty string for `extra` unless a precompiled app sheet follows the project sheets. Local font URLs in CSS resolve relative to the sheet or, for a leading slash, the app root. File contents participate in `fingerprint`. A successful native build publishes `styles.update` by atomic replacement.
3. Set `plan.stylesheets` to the emitted count. For each native or Canvas `style-N.sheet`, write `uiBuildHost.assetModule(a,bytes,false)` to `style_N.silk`. Use the same helper for a release JS `app_bundle.silk` and optional engine bytecode `app_image.silk` and `core_image.silk`. In development, write `style_updates.silk` with `assetModule(a,path,true)` when sheets are present.
4. Write `uiBuildHost.source(a,&plan)` to `main.silk`. For browser targets, `uiBuildHost.page(a,&plan)` produces HTML for a colocated `app.wasm` plus the target's JS loader. The DOM loader is in `loom/wasm/web/silk-ui-dom.js`. A Canvas app supplies its own `app-host.js` exporting `runApp`.

## Migrating precompiled styles

`uiBuildStyles.asset` and the optional final `extra` input to `emit` accept
compact VCS1, SILKSHT and [compiler-produced SILKCSS](../css/README.md#reading-existing-stylesheet-assets).
The build emits compact sheets in input order. For an existing SILKUIST
update containing a mix of formats, `uiStyleLoader.decodeInto` places the
converted trees in caller storage. `Watch.poll` stages and validates the
whole candidate before replacing active roots. A capacity failure can be
retried with larger storage. Use a separate arena for each live snapshot.
[The benchmark](style_loader_bench.silk) measures conversion and reload
separately on the original showcase asset.

## Application adapters

A native or Canvas entry point receives `&uiBuildHost.Launch`. The app exports `loom`, `canvas`, `engine` or `node`, returning an `i32` exit code. Node receives a second argument of type `&pool.WorkPool`. When `plan.natives` is enabled on a JS host, the final argument is the result of `natives.all()`. The dispatcher type belongs to the project. The launch record supplies window configuration, capability requests, bundle bytes, optional images and the development update path. The adapter applies those settings to the runtime it selects. A DOM adapter exports `open() -> usize` and `call(usize,u32,f64,f64,f64) -> f64`.

Call `launch.adopt(&mut sheets,roots,scratch)` to check and install the assets in order. Supply one scratch `css.CompiledSheet` per asset. Use `uiStyleLoader.Watch` on the update path for hot reload. The runtime keeps the asset bytes borrowed for the lifetime of the sheets.

Run `silk run --target ui-build-tests --backend=direct` or replace `direct` with `llvm` to check the build tools.
