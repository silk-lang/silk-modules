# SilkUI window client

The [tree guide counter](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/docs/examples/window/src/client.silk)
uses SilkUI's mutation protocol without a framework. Add a path dependency
on `ui_docs_window_client` and import `Counter` and `Client`.

The host provides a tree with room for IDs 1–3, calls `start` once,
then calls `pump` after feeding input into its runtime. The client
consumes the event queue. A click changes “Click me” to “Clicked once”,
then “Clicked again”. Further clicks still increment the counter and
reuse the same measurement. `style` supplies the hover paint and the
window draws the label using the bundled Noto Sans font at 18 px.

Run from this directory. The first command exercises headless input,
layout, hover, keyboard activation and state. The second runs the X11
example. The last checks presentation with an actual window readback.

```sh
silk run --target tests
silk run --target window
xvfb-run -a silk run --target window --backend=llvm -O3 -- --check
```
