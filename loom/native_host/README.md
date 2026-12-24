# Loom native host

This package runs a retained Silk UI tree, styled by `silkui.styled`, in a
native window under the retained inspector. The window comes from
[`silkui/native_host`](../../silkui/native_host/README.md): the window
bridge (X11, Wayland, Win32, AppKit) with WebGPU presentation through Dawn.

`run` in [lib.silk](lib.silk) owns the loop. Each frame it dispatches the
inspector's queued input, restyles, lays out and paints with
`loom/retained_styled.silk`, and presents the pixels. Window input goes to
the tree through `silkui.host.translate`.

With `inspector.state.liveFrames` on, the host does what the original Silk's window host
does for the inspector:

* A `screenshot` waits for the next frame. The host asks the window for a
  copy of that frame (`BridgeWindows.requestCopy`), presents it, and passes
  the rows read back from the GPU to `Inspector.afterLiveFrame`. The reply
  carries `"source":"gpu"`. If the copy fails, the screenshot falls back
  to the CPU pixels of the same frame.
* `performance` reports `windowMs` when the window opened and `gpuMs` when
  its WebGPU device was ready (`BridgeWindows.gpuReadyAt`).

Frames that no screenshot asked for are not copied.

## Example

`loom-native-inspect` ([example.silk](example.silk)) shows a toolbar of three
buttons and a panel from a stylesheet. Run it from this directory:

```sh
silk task graphics prepare                  # from the repository root
python3 window/bridge/check.py linux       # from the repository root
silk build --target loom-native-inspect -O2
LD_LIBRARY_PATH=../../build/window/native SILK_UI_INSPECT=/tmp/app.sock \
  .silk-cache/out/loom-native-inspect
```

Then ask it with `ui-inspect-cli --connect /tmp/app.sock screenshot` or any
other inspector client. `--cpu-shots` answers screenshots from the CPU
pixels instead. `--until-unlinked` ends the app once it served a request
and its socket file is gone, which the check uses.

## Checking

```sh
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json python3 loom/native_host/check.py
```

For the direct and LLVM backends, [check.py](check.py) runs the example
under Xvfb, asks for a screenshot and checks `"source":"gpu"` and the
app's colors. It compares the copy with a CPU screenshot of the same scene
from a `--cpu-shots` run (at most 2 per channel apart; lavapipe gives 0)
and checks that `performance` has non-zero `gpuMs` and `windowMs`. It
skips with a message when the Dawn runtime, the bridge library, xvfb-run
or a Vulkan driver is missing.
