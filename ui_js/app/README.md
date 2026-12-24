# JavaScript application launcher

This Vel package runs a Vite application on [the Node host](../node/).
Use a trusted project with Node 24, Vite 8 and the pinned
`@silkui/vite` 0.1.15 package. The default executable exposes no native
functions. The example executable implements the original native primes
project with a Vel provider. Both support X11 and headless runs.

From the modules checkout, use the [npm integration task](../packages/)
to bundle all four starter projects and exercise them on both backends.
The original JavaScript, JSX, TypeScript and Vite configs run unchanged.

```sh
vel task ui-packages ../modules
(cd ui_js/app && vel build --target app --backend=llvm -O3)
bundle=$(realpath build/ui-packages/*/silkui/examples/react/dist/app.js)
(cd ui_js/node && ../app/.vel-cache/out/app "$bundle" --headless ../app/counter.script)
```

Omit `--headless ../app/counter.script` to open an X11 window. The
runner loads the bundle and its optional adjacent `.vcs` stylesheet.
Use `--watch` before the path to poll the `.js.stamp` file every 200 ms.
Changing its contents starts a new realm and tree. The host reserves
exit code 75 in this mode. `--no-window` starts a headless event loop
without a script. [The reload check](watch-test.mjs) rewrites a bundle
and its stamp, then verifies that the old realm's global state is gone.

`--dev PORT` replaces the bundle path. The host connects to the
`@silkui/vite` development server on that port, runs the module runner it
sends and applies hot updates in place, so React components keep their
state. An update that nothing accepts asks for a full reload: the realm
exits with 75 and the launcher starts a new realm and tree, which connects
again. With `host: { command: "/path/to/app" }` in the plugin options,
`vite` starts the host itself. [The dev check](dev-test.mjs) runs the
upstream React dev fixture against the real host.

For a separate project, run `VEL=vel sh ui_js/packages/compiler/build.sh`
in this checkout, then run `node /path/to/vel-modules/ui_js/packages/bundle.mjs`
in the application directory. Keep the project's Vite config and dependencies.
For rebuilds, add [velStylesheets](../packages/vite.mjs) alongside the
the original Silk plugin and use Vite's normal build watch mode.

## Native calls

[The primes dispatcher](primes.vel) matches the upstream JavaScript IDs,
returns 64-bit results as decimal strings for BigInt conversion and forwards
division errors to JavaScript. Asynchronous prime counting runs an odd-only
sieve on a Vel worker thread. Up to eight jobs can be outstanding, with
a 2 ms completion poll. Other example functions run on the host thread.
The example keeps the upstream greeting for compatibility.
[The starter builder](starters.mjs) supplies signatures for this example to
the upstream code generator. Other applications can provide a SilkJS
`NativeHost` to [launch](lib.vel) with an explicit runner path. The launcher
uses the current working directory for the adapter's auxiliary files.

Remaining work includes automatic native binding discovery, the full
capability composition API, generated release hosts and embedded assets,
model restoration on reload, inspector
connections and non-X11 native windows.
