# Loom 3D

The `gfx_loom` path dependency connects a typed Loom-style component to
[CanvasEngine](../engine/README.md). See the [examples](examples/main.vel)
for a complete headless application including frame driving, pointer input,
scale changes and props. The package uses the same WebGPU device and render
target for meshes, extruded text, SVG and vector paths.

## Running

Prepare Dawn with `sh gpu/prepare.sh` from the repository root. Run these
commands from this directory. The programs use Vulkan. Select a software
driver through `VK_DRIVER_FILES` when needed.

```sh
(cd tests && vel run --backend=direct)
(cd tests && vel run --backend=llvm -O3)
(cd examples && vel run --backend=direct)
(cd examples && vel run --backend=llvm -O3)
```

Set `VEL_GFX_CPU_ONLY=1` for the hierarchy and gesture tests without opening
a device. GPU tests check actual color readback, publication ownership,
resize, idling, retained geometry, weight changes and explicit device
recreation with font restoration. Lifecycle tests also call
`wgpuDeviceDestroy` and process Dawn's loss callback on an idle host.
This exercises device loss without a hardware failure.

## Embedding

* Mount a `Host3d` with a library path, backend, surface ID, CSS bounds,
  scale and shared-texture preference. Load the font bytes before the
  first text frame. `loadFontBytes` retains one owned copy. Alternatively
  validate a single shared face with `HostFonts.load` and pass it to
  `shareFont` on any number of hosts. Recreating a device transfers the
  existing font without copying or validating it again. Dropping the host
  releases the canvas and GPU device. Explicit `unmount` consumes the host
  and reports the number of GPU resources remaining after release.
* Use `run3d` or `run3dWithProps` to construct a `Runtime3d`. A component
  provides typed scene, update and subscription functions. Returning true
  from update schedules a rebuild. Call `propsChanged` to deliver new props.
  `collect` registers native Loom frame, resize and scale subscriptions.
  The embedding app forwards these events to `stepFrame` and `layout`.
  Time is monotonic in seconds. A clean static scene still checks for
  device loss when pumped and submits no rendering work. Idle hosts register
  a 250 ms timer per token. On device loss the host retires outstanding GPU
  handles and requests a rebuild on the next frame. Components subscribing
  to device events receive `DeviceLost` followed by `DeviceRecreated`.
  Use `deliver` to apply a completed Loom compute job once on the host
  thread and optionally schedule a new frame.
* Append one scene root using `NO_NODE3D`, followed by children using
  parent indices. The tree computes structural keys with the upstream
  FNV-1a tag numbering and rejects duplicate keys. Supply explicit keys
  for nodes that can move during a gesture. Use `pushBytes`, `pushPath`
  or `pushInstances` to allocate pooled data. Pool ranges stay valid until
  the next clear. The arenas retain capacity across builds.
* Use `InstancesSpec.make(count)` for repeated geometry, material and
  transform lists. `tree.instances(spec)` copies the rows into the arena.
  Geometry and material lists repeat independently. A missing matrix
  defaults to identity. `instancesWithWriter` gives the writer reusable,
  zeroed storage for 16 floats per transform. The node keeps the supplied
  generation for host-side tracking. Reconciliation still evaluates the
  batch on each rebuild.
* `ReconciledFrame` composes parent transforms in insertion order. It
  accepts perspective or orthographic cameras, point and directional
  lights, post effects, primitive and instanced meshes, text, extruded SVG
  and filled vector paths. Inactive subtrees are skipped. The host reuses
  geometry for transform and material changes. Direct edits through
  `host.tree` require `host.requestRender()` before stepping.
* `pointer` takes viewport CSS coordinates. Local coordinates, NDC, hit
  distance, world position and plane UVs are available on dispatches.
  Hover enters from the root, leaves from the leaf, and button and motion
  events bubble toward the root. Drag starts at six CSS pixels. A cancel
  ends the drag and suppresses clicks. The event batch is reused.
* For zero-copy presentation consume `sharedFrame` on the same device and
  validate it with `canvas.current`. For readback set `capturePixels` and
  request a render, then use `canvas.target.image()`. The existing
  [canvas bridge](../ui_bridge/lib.vel) associates the image with a
  generation-checked Silk UI canvas node.

## Coverage and limits

[FullscreenScene](examples/fullscreen_scene.vel) ports the orbiting torus,
satellite, shaped label, light, bloom, AgX, drag, wheel and click controls.
[Poster](examples/kinetic_poster.vel) uses the upstream halftone wave and
edition switch with the original 24 × 12 dot layout. Native scenes have
room for 296 meshes. The SK3D v1 packet limit stays at 256. A frame
supports 24 point lights and eight combined text, SVG and path slots.
Text uses one loaded face, weight, depth and bevel. SVG uses secure static
geometry and one material. The engine's shadow and post filters apply.

## Desktop launcher

Run `vel task graphics prepare` once on x86-64 Linux. With a Vulkan driver
and an X11 display, run `vel task graphics demo` followed by a mode name.

* `hybrid` opens the orbit scene with mood and finish swatches at top left.
* `fullscreen` fills the window with the animated scene.
* `viewer` starts the same model at rest with a matte finish.
* `spatial` puts a clickable decimal counter on a tilted mesh.
* `poster` cycles the ink palette when clicked.

Drag to orbit and scroll to zoom in the first three modes. Click the
torus to toggle motion, press C to cycle mood, M to toggle finish and
Escape to quit. The X11 launcher presents CPU readbacks and reuses the
last rendered frame when idle. `vel task graphics demo-smoke both` exercises
all modes on private Xvfb displays, checks both frames against the window
and verifies the spatial counter advances after a synthetic click.

The launcher adapts the hybrid controls, viewer and spatial card. The
full studio panels, generic hosted UI planes, viewer hover styling,
shader compilation, custom prism
shading, hosted 2D trees and their timers, feedback and keyboard focus
remain open. UI planes currently participate in picking only. UI text
uses the same font path as 3D text. The text-overlay, SVG surface,
UI-overlay and shader-graph tags return `SceneError.Unsupported`.
The original visual and throughput baselines have not been established.
