"""JavaScript apps on the retained UI tree (ui-js)."""
TITLE = "UI from JavaScript"
ABOUT = ("Silk's `silk-ui/modules/js/bench` (frames, computed, headless) and the T3 restyle benchmark "
         "against [ui_js/bench](../../ui_js/bench/). No pair runs today; the rows below say why.")


def cases(ctx):
    yield ("frames: demo app, 360 frames",
           "Silk's release ui-js-bench-frames exits with \"the app failed\" (exit 2) on its own "
           "modules/js/demo/app.js and on ui_js/examples/demo.js; the scripts both sides do run "
           "(counter.js, markdown.js, passive.js) make no mutations, so they measure nothing")
    yield ("computed: getComputedStyle and layout reads",
           "Silk's ui-js-bench-computed stops with \"Invalid benchmark UI mutation\" (index=1 "
           "reason=5) and the Node bridge reports the host closed its pipe, on Node 22 and 24")
    yield ("restyle: T3 Code New thread page inputs",
           "ui_js/bench target ui-restyle-bench does not compile with Silk 687: feed.silk:23 "
           "error V0075 (reference lifetime does not satisfy required lifetime bound)")
    yield ("headless: React counter through Node",
           "needs the pinned npm workspace (silk task ui-packages) and the vite bundles from "
           "ui_js/bench/build.mjs on the Silk side and modules/js/bench's vite build on the original Silk side; "
           "not provisioned by this suite")
