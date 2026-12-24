# Loom 3D

The `gfx_loom` path dependency connects a typed Loom-style component to
[CanvasEngine](../engine/README.md). See the [examples](examples/main.silk)
for a complete headless application including frame driving, pointer input,
scale changes and props. The package uses the same WebGPU device and render
target for meshes, extruded text, SVG and vector paths.

## Running

Prepare Dawn with `sh gpu/prepare.sh` from the repository root. Run these
commands from this directory. The programs use Vulkan. Select a software
driver through `VK_DRIVER_FILES` when needed.

```sh
(cd tests && silk run --backend=direct)
(cd tests && silk run --backend=llvm -O3)
(cd examples && silk run --backend=direct)
(cd examples && silk run --backend=llvm -O3)
```

Set `SILK_GFX_CPU_ONLY=1` for the hierarchy and gesture tests without opening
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
  Enable `lossReason` to receive WebGPU's callback reason. Enable
  `error` to receive `Error(stage,detail)` for resize, reconciliation,
  recovery and rendering failures. The same calls still return the error.
  Use `deliver` to apply a completed Loom compute job once on the host
  thread and optionally schedule a new frame.
* Enable `appearance` or `windowFocus` on `Subscriptions3d` for native
  host changes. Assign `Runtime3d.nativeSubscriptions` to register
  timers with `every` and key bindings with `shortcut`. Reserve the host
  token for its internal idle timer. Return `nativeEvent(hostToken,token,event)`
  from the enclosing Loom program's handler and pass the result to
  `Runtime3d.send` during update. See the [nested runtime test](tests/lifecycle.silk).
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
* Use `tree.shapedText(&options)` for a Text3d node with wrapping, bidi
  layout and up to six OpenType axes. It copies text, family and variations
  into the arena. Set `node.extrude.scale` in world units per CSS pixel.
  The default is 0.025. A changed width or axis rebuilds geometry. Reusing
  the same content at another pool offset keeps the mesh.
* Use `tree.uiText3d(&outlines)` with
  [text extracted from a laid-out UI](../extrude/README.md#text-from-a-laid-out-ui).
  The arena copies the contours and glyph boundaries. They work with
  multiple source fonts and survive changes to the canvas font.
* Use `tree.vectorPath(VectorPathSpec.fromCommands(segments))` for SVG-backed
  paths with fill, stroke, world size, opacity and overlays. `withTrim`
  accepts a normalized range and phase offset. Each subpath trims and
  wraps independently. Positive depth produces an extruded SVG mesh.
  The source tag and key stay stable when switching presentation.
* A raw `VectorPath` with `tree.pushPath` uses nonzero winding by default, including self-intersecting
  and overlapping paths. Set `node.fillRule = .EvenOdd` to alternate between
  filled areas and holes at each contour.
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
  [canvas bridge](../ui_bridge/lib.silk) associates the image with a
  generation-checked Silk UI canvas node.

## Coverage and limits

[FullscreenScene](examples/fullscreen_scene.silk) ports the orbiting torus,
satellite, shaped label, light, bloom, AgX, drag, wheel and click controls.
[Poster](examples/kinetic_poster.silk) uses the upstream halftone wave and
edition switch with the original 24 × 12 dot layout. Native scenes have
room for 296 meshes. The SK3D v1 packet limit stays at 256. A frame
supports 24 point lights and eight combined text, SVG and path slots.
Text uses one loaded face per host. Extruded SVG uses one material. The engine's shadow and post filters apply.

The host renders with the engine's default Studio profile, the original Silk frame
pipeline, as upstream does. World planes and pixel layers are decoded from
sRGB to linear light, tone mapped and encoded again, so a plane shows the
ACES (or, with `withAgx`, AgX) mapping of its colour, not the raw bytes.
The tests derive expected colours from that transform. Overlays blend after
tone mapping and keep their bytes. The sky animates with the frame time.

`View3d.customMesh(CustomMeshHandle.of(&mesh,generation))` draws a
caller-owned indexed mesh through a geometry slot. Keep the mesh alive while
a scene shows it and raise the generation after editing it in place.

## Desktop launcher

Run `silk task graphics prepare` once on x86-64 Linux. With a Vulkan driver
and an X11 display, run `silk task graphics demo` followed by a mode name.

* `hybrid` pairs the orbit scene with a Loom sidebar. Its four buttons change
  the material, backdrop, type weight and bevel depth.
* `fullscreen` fills the window with the animated scene.
* `viewer` starts the same model at rest with a matte finish.
* `spatial` mounts a live Loom counter on a tilted mesh.
* `poster` cycles the ink palette when clicked.

Drag to orbit and scroll to zoom in the first three modes. Click the
torus to toggle motion, press C to cycle mood, M to toggle finish and
Escape to quit. The X11 launcher presents CPU readbacks and reuses the
last rendered frame when idle. `silk task graphics demo-smoke both` exercises
all modes on private Xvfb displays, checks both frames against the window
and verifies the spatial counter advances after a synthetic click.

`Run3dSettings.withCheck(true)` turns `run3dWithProps` and `runHybrid`
into a scripted check. After three presented frames a second Xlib
connection sends a real button press and release to the middle of the
3D viewport. The loop must receive both, the host must pick something
under the press, three more frames must present and the window must
close on request with no GPU resources left. The
[window checks](window_checks/main.silk) run the hybrid studio, the
kinetic poster and the viewer this way:

```sh
cd window_checks
xvfb-run -a -s "-screen 0 1600x1000x24" silk run --backend=direct
xvfb-run -a -s "-screen 0 1600x1000x24" silk run --backend=llvm -O3
```

A failure exits with 40 to 48, named in
[window_check.silk](window_check.silk).

## Surface and shader layers

The [six-scene readback test](tests/parity.silk) uses the same mounted
device for a box, instances, a prism, a custom shader graph, 2D and 3D
text, an SVG plane, an SVG mesh, a UI plane and a UI overlay. World
surfaces share mesh depth. Overlays blend after postprocessing.

* Use `tree.pushPixels` to supply `image` for `UiPlane` or `UiOverlay`.
  Pass tightly packed SilkUI colors in 0xRRGGBBAA order and set the
  physical size in `surfWidth` and `surfHeight`. An explicit nonzero
  `instanceGeneration` skips pixel comparisons. Increase it each time
  those pixels change. The overlay transform uses clip coordinates.
* Use `tree.text2d(text, Text2dSpec.defaults())` for centered text on
  a world plane. Set the raster dimensions and font size with `withSize`.
  Choose `Text2dSpec.overlayDefaults(width,height)` for a screen overlay.
  Text uses the host font. The arena escapes text, color and font family
  before recording the SVG display list.
* Use `tree.svg(markup,spec)` with `SvgSpec.plane(width,height,w,h)` for
  a world plane or `SvgSpec.overlayDefaults(width,height)` for an overlay.
  Changing opacity or double-sided rendering reuses the same texture.
  The display list also drives pointer hit testing on world planes.
  Subscribe with `EVENT3D_SVG_HIT` and check `svgHit` and `svgNode`.
* Use `tree.svg3d(markup,Svg3dSpec.defaults(width,height))` for an
  extruded mesh. SVG defaults to `SecureStatic`. Select `SecureAnimated`
  to sample animation at frame time. The `HostAssetsStatic` and
  `HostAssetsAnimated` modes resolve images registered with
  `host.assets.registerAsset(url,bytes,mediaType)`. The host tracks
  asset changes and reuses geometry and textures for identical samples.
* Use `ShaderGraph` with WGSL from `shader_graph.lowerToWgsl` in
  `data`. Default shader and prism nodes use the shared orb graph.
  Pipeline validation is synchronous. Check `Shader` events for the
  applied or failed program. A static scene needs no animation tick
  for compilation. The compositor retains pipelines and skips texture
  uploads when the source and size are unchanged.

## Hosting a Loom tree

[Card](examples/card.silk) mounts a typed driver with `HostedUi.mount`.
The caller supplies tree storage, layout scratch and a painting callback.
Call `frame` with the current time, then `plane` to append the resulting
pixels to the arena. Reuse the image generation while the component is
idle. Pass the picker result to `pointer` to route events in local CSS
coordinates. Call `resize` when the physical dimensions or scale change.

For a sleeping event loop, use `wake` for worker replies and
`nextDeadline` for timers. Check `hasRunnableWork` after a bounded
`pump` or frame. Call `close` before replacing a component. An external
loader can deliver resource outcomes via `resource`. The hosted mutation
filter reports unsupported external stylesheet and font requests to the
caller. See [the hosted tests](tests/hosted_tests.silk) for scheduling,
virtual lists, resource events and worker shutdown.

The launcher adapts the hybrid controls, viewer and spatial card.
The original visual and throughput baselines have not been established.

## Hosted Loom planes

`UiPlaneSpec.loom(width,height,widthWorld,heightWorld,factory)` puts a
live Loom component on a keyed world plane, as the original Silk's
`UiPlaneSpec.loom` with `HostedUi.component` does. Build the factory
with `HostedUiFactory.component<State,Msg>(description)`, where the
description holds the initial state, the program, the tree view, the
route and the paint functions. The typed host keeps one
`HostedUiManager` entry per plane key. It mounts the component the
first time the plane appears, keeps it across rebuilds, remounts it
when the component type changes and closes it when the plane goes away
or the host unmounts. Pointer input reaches the component through the
plane's pick coordinates. The host keeps rendering while a hosted root
wants frames. See `SpatialUiScene` in the
[typed examples](examples/api_examples.silk) and the phase 5 checks in
[the tests](tests/phase5_tests.silk).

`UiOverlaySpec.loom(width,height,factory)` and
`UiText3dSpec.loom(width,height,factory)` host a component the same
way. An overlay paints the root into its screen texture and takes pointer
input before the scene under it, since overlays draw on top. A hosted
text layer shapes every text node of the root in document order, one line
per node (its value, else its label), at 70 percent of the tallest line
box, capped so the lines share the layer height. Set the family with
`UiText3dSpec.withFontFamily`. It defaults to sans-serif. When the
device is lost, the host closes every hosted root, as the original Silk's
`closeHostedOnDeviceLoss` does, and remounts them on the next scene.

The original Silk hosted roots emit font, stylesheet, image and icon mutations and
the bridge strips the four it cannot serve: declared and loaded font
faces, font stylesheets and stylesheets loaded by URL. In the port a
component declares its resources with
`HostedUiFactory.withResources<State>(hook)`. The hook sees the model
after each painted frame and lists every resource declared so far. The
manager filters the new ones, keeps the rest and counts the stripped
ones per root (`strippedWarningCount`) and per host
(`totalStrippedWarnings`, which keeps the counts of closed roots). Each
root has a `wakeToken`. `driveByWakeToken` and `driveBySurface` (by
plane key) drive a single root, and the host drives the root under a
plane right after pointer input reaches it.

## Hybrid shells

`HybridApp` pairs a 2D Loom shell (`Shell2d`) with an embedded typed
scene (`Embed3d`). The shell names the viewport node. The scene fills
its laid-out bounds, takes props from the shell model and sends its
outputs back as shell messages. `Hybrid3dHarness` mounts both for
tests, clicks by test id or by position and follows layout and scale
changes. `mountWithSetup` runs a hook on the headless host before the
first frame, as the original Silk's scheduler setup hook does, and
`Test3dHarness.mountRun3dWithSetup` does the same for a single scene.
`runHybrid` opens the window for a hybrid app. See
`studioApp` in the [typed examples](examples/api_examples.silk),
[HybridStudio](examples/hybrid_studio.silk) and the
[KineticPoster](examples/poster3d.silk).
