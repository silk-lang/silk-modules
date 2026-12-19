# WebGL2 for Vel WebAssembly

`gfx_webgl` submits indexed triangle meshes and fullscreen passes from a Vel `wasm32-unknown-unknown` guest. The browser binding owns one WebGL2 context. The guest owns draw order, resource IDs, shaders and scene data. No package manager, asset loader or scene framework is required.

## Connect a guest

From a sibling package under `gfx`, add this dependency:

```toml
[dependencies]
gl = { path = "../webgl" }
```

Provide a canvas, Wasm bytes and a `Map` from filenames to complete GLSL ES 3.00 source strings. Each shader starts with `#version 300 es`. Quoted `#include "shared.glsl"` lines expand recursively against the same map, without fetching files.

```js
import { createGL } from '../webgl/host.mjs';

let guest;
const env = createGL(canvas, () => guest.memory, shaders);
const { instance } = await WebAssembly.instantiate(wasmBytes, { env });
guest = instance.exports;
guest.init();
guest.paint();
```

`createGL` returns flat `env` imports. Merge other imports into `env` as needed. Call drawing functions only after the guest's exported memory is available. The binding reads strings, matrices and mesh data synchronously and never keeps pointers into Wasm memory. For a browser loop with input and resize handling see [browser.mjs](browser.mjs).

```vel
import gl

export fn init() {
  gl.program(1, "screen.vert", "screen.frag");
}

export fn paint() {
  gl.begin(0);
  gl.state(false, false, false, false);
  gl.use(1);
  gl.f3("color", 0.1, 0.6, 0.9);
  gl.fullscreen();
}
```

## Drawing

- Program, mesh and target IDs have separate namespaces. `program(id, vertex, fragment)` links or replaces a program. `use(id)` selects it. Uniform locations are cached per program. Use `f1` through `f4`, `int1` for integers and booleans, and `m3` or `m4` for column-major `&[f32]` of exactly 9 or 16 values. Array elements use names such as `lights[0]`. Optimized-out uniforms are ignored.
- `mesh(id, vertices, indices)` uploads or updates a mesh. Each vertex is ten `f32` values: position XYZ at location 0, normal XYZ at 1, and four application-defined values at 2. Indices are `u32` triples, zero-based. `draw(id)` submits those triangles. `fullscreen()` draws three vertices without attributes; generate positions from `gl_VertexID` in the vertex shader.
- `state(depthTest, depthWrite, cull, blend)` configures LEQUAL depth testing, depth writes, back-face culling with counterclockwise fronts, and premultiplied source-over blending. `additive()` enables ONE + ONE blending until the next state change.

## Targets and passes

- `target(id, width, height, attachments, depth, linear, hdr)` allocates one or more clamp-to-edge RGBA textures and optional 24-bit depth. Dimensions are in pixels. Set `linear` for bilinear sampling instead of nearest. `hdr` requests RGBA16F; the host falls back to RGBA8 if unavailable. Write display-ready colors when drawing to the canvas; the binding does not apply color transforms.
- `targetMSAA` adds a final sample count. It selects a supported count no greater than requested, falling back to single sampling. Changing passes resolves each multisampled color attachment automatically. Depth is not sampled or resolved.
- `begin(id)` binds the target, sets its viewport and clears color to transparent black and depth to one. `load(id)` binds without clearing. Zero selects the opaque canvas at its current drawing-buffer dimensions. Set the canvas size in the browser host before beginning a frame.
- `texture(name, unit, targetId, attachment)` binds a color attachment to a sampler in the current program. Both unit and attachment are zero-based. Switch away from the source target first. `mipmaps(id)` regenerates the target's mip chain after rendering and before sampling. Linear targets use trilinear filtering and up to 4× anisotropy when available.
- Reuse stable IDs. Repeating an unchanged target request retains its contents; resizing replaces the allocation and discards previous contents. Programs, buffers and targets belong to the context. Recreate the guest's resources after context loss.

Missing shader files, include cycles, shader compilation or linking failures, invalid IDs, malformed uploads and unsupported framebuffer configurations throw JavaScript exceptions. The guest must match GLSL uniform types, fragment output locations and sampler bindings to its passes.

## Optional browser loop

`await run(canvas, wasmBytes, modelBytes, shaders, storageKey)` from `browser.mjs` starts a page-lifetime animation loop. Pass model bytes as a `Uint8Array`. Use `createGL` directly instead if you need your own lifecycle or input handling. The loop expects these guest exports:

- `memory`, `modelBuffer(byteLength)` and `init(seed)`. Return a nonzero address for the model, then return `1` from `init` after the host has copied it.
- `resize(width, height, left, top, right, bottom, pixelWidth, pixelHeight)` in CSS pixels except for the last two values. Insets come from the root CSS properties `--sal`, `--sat`, `--sar`, `--sab` and default to zero.
- `frame(seconds, motionAllowed)`, `pointer(phase, id, x, y, mouse, seconds)` and `key(ascii, down)`. Frame time is a delta capped at 0.1 seconds. Pointer phases 0–5 are down, move, up, cancel, mouse leave and window blur. Keys are uppercase ASCII letters and digits.
- `save()` on hide and `resume(hours)` on return. For persistence, call `env.browser_storage(address, length, numericCount)` during initialization with space-separated field names (numbers first, then booleans). Call `env.browser_save(...values)` to save. The host calls `restore(...values, hours)` for a valid stored record. Omit the storage key to skip persistence.

## Verification

Run `node --test host.test.mjs` in this directory. The tests use a recording WebGL context and need no browser, GPU or npm packages.
