# Browser WebGPU

The freestanding wasm32 guest uses the same [202-function WebGPU schema](../webgpu/sys)
as the native library. The [browser host](host.mjs), [schema](generated_schema.mjs),
[host tests](host.test.mjs), [sample runner](runner.mjs), [canvas test](canvas-test.mjs)
and [fixtures](fixtures.json) come from
[the original Silk's WebGPU browser package](https://github.com/silk-lang/modules/tree/f87d6157/lib/native/modules/gpu/webgpu/browser).
The host runs as standard ECMAScript modules. Silk imports live under
`env`. The two runners instantiate the Silk guest with those imports.

## Verification

Run `sh gpu/check_browser.sh` from the repository root. You need Silk with
freestanding LLVM entry export support, wasm-ld on PATH, Node 22 or newer,
Playwright, pngjs, and Chromium. Set `SILK` and `CHROMIUM` for installations
outside PATH and `/usr/bin/chromium`. Linux also uses xvfb-run, Xvfb and
xauth to exercise canvas presentation on an isolated display. The harness
intercepts all requests and serves the guest and modules from local files.
SwiftShader and the browser's experimental WebGPU flags are enabled only
in this test process.

The checks run 11 host tests, compile the [guest](main.silk) with Direct
and LLVM, exercise cancellation and stale tokens, then execute each build
in Chromium. The six [sample workloads](samples.silk) use the same WGSL
and PNG references as the native examples. The runner compares all color
channels to the original tolerances, checks all 4,096 compute results and
verifies the browser compositor's pixels after configuring and resizing
a canvas. It checks for leaked WebGPU objects, callbacks and allocations
after each session. Run `python3 gpu/browser/generate.py` after changing
the native shaders to refresh the embedded [shader text](shaders.silk).

## Guest integration

Use `--target wasm32-unknown-unknown --cfg wasmHostImports`. Import the
[raw WebGPU declarations](../webgpu/sys/lib.silk) from the root workspace
and pass a `WebGPUHost` instance's `imports` under `env` when instantiating
the module. Then call `host.attach(instance)`. Keep the allocator and ten
callback exports in your guest entry as shown by [main.silk](main.silk).
The example allocator uses an instance-local 4 MiB heap.

[The runtime](runtime.silk) supplies a browser surface constructor for an
HTML ID or selector, callback registration helpers and pinned completion
slots. The caller owns callback storage and keeps it at a stable address
until completion or cancellation. Promise settlement only enqueues work.
Pump `wgpuInstanceProcessEvents` from the owning thread between polls and
avoid holding live references to callback slots across a pump. Call
`webgpu_cancel_future` before retiring a still-pending slot. Cancel the
device callbacks before releasing the last device reference. The demo
allows one active sample or canvas session per instance. It copies at
most 1,024 diagnostic bytes and the first compilation message's position.

Unlike native Dawn, the browser provides no blocking wait or external
platform handles. Zero-timeout waits and explicit processing are supported.
The app has to request a browser adapter from a secure origin.
