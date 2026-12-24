# SVG host and 3D meshes

This package ports [the original Silk graphics SVG host](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx/modules/svg/src) to Silk. [The manifest](silk.toml) connects the CPU SVG and font libraries, [SVG GPU](../../svg/gpu/), [WebGPU](../../gpu/webgpu/) and [extrusion](../extrude/). Use the path dependency name `gfx_svg`. [The tests](tests/main.silk) include executable examples.

## Textures and documents

Create a lazy `SvgHost.make(a)` and pass the same device to all its GPU methods. Silk takes already parsed `&[fonts.Font]` on each bake. The caller owns the font database and must advance the font epoch when faces or fallback order change. Font bytes need to stay live through the call. The host stores no borrowed font bytes. Viewport dimensions must be in 1…8192.

- `bakeSvg` returns a WebGPU texture and view suitable for sampling or readback. Its eight-entry LRU caches the last lowered scene for each font epoch and viewport size. Repeated identical markup skips parsing, shaping and coverage computation. A new texture is returned for each call. Call `host.recycle(target)` exactly once when finished with that texture to make it available for later bakes of the same size.
- `createDocument` copies the source and returns a document ID. `bakeDocumentIfDirty` reuses the texture until resize or destruction. Never recycle document textures manually. Dirty state includes explicit invalidation, size, font epoch, host asset epoch in asset modes and changes to sampled time for animated documents. An unchanged document returns immediately without recording or submitting. The host reparses changed documents.
- `hitTestDocument` tests the most recent successful recording back to front. It reports source element indices and the invoking use element where available. The retained list supports winding, clip coverage and pointer-events="none" presentation attributes. CPU-rendered ranges use pixel alpha and report their outer element. Full SVG pointer-event semantics and nested document IDs remain incomplete.
- `resizeDocument`, `markDocumentDirty`, `isDocumentDirty`, `needsBakeDocument`, `destroyDocument` and `documentCount` manage retained documents. IDs are monotonic within a host. Destroying a document recycles its target. The device owns all GPU objects, including pooled textures and renderer resources. To release them together, take a device mark before the first bake, drop the host and all targets, then reset to that mark when all intervening resources can be discarded. Many distinct sizes can increase device memory usage until reset or teardown.

## Inputs and animation

`HostAssetStore.make(a)` keeps owned data URLs for explicitly registered assets. Register, replace, remove and clear operations update its epoch. Use the same store for a document's lifetime. Host asset modes resolve direct image, feImage and use URLs from the store. Secure modes skip these lookups. All modes allow embedded data resources. No mode opens files, fetches URLs or executes scripts. Individual registered assets are limited to 16 MiB. Relative URL resolution, nested external references and external font and stylesheet loading remain incomplete.

Animated modes use the shared [SVG sampler](../../svg/README.md#animation-and-host-assets). This supports SMIL, motion paths and CSS keyframes. Secure modes bypass the host registry. The [host adapter](sampling.silk) resolves registered URLs after sampling, before recording. Event-driven timing and arbitrary CSS property interpolation remain incomplete.

## Extrusion

`parseAndRecordDisplayList` and `extrudeSvgToPbrMesh` work without a GPU. The latter samples time zero. `extrudeDisplayList` also accepts an existing recording. Both produce a centered indexed PBR mesh using the requested scale, depth, bevel size and bevel segment count.

[The contour pass](extrude_svg.silk) sweeps device-space edges at vertex and intersection heights. It accumulates winding separately per paint command and takes their union. The symmetric difference of adjacent strip boundaries recovers horizontal sides. This preserves holes while removing internal walls in overlapping shapes. The path extruder generates caps and bevels. Cap UVs map the SVG viewport to the unit square.

Unsupported features include filters, clip paths, masks, non-normal blending, projective transforms, non-scaling strokes and rasterized content, including nested SVGs. On encountering one, the operation returns a typed error or, with `fallbackPlane`, a viewport-sized beveled slab and the feature name. Unsupported CSS can be ignored by the underlying SVG reader before detection. The recording fixes curve flattening at 1/8 device pixel. The sweep accepts up to 8,192 input edges, 32,768 heights and 32,768 boundary pieces. Intersection search is quadratic. Nearly coincident edges, self-touching rings and oversized bevels can yield degenerate contours.

## Verification

Prepare [Dawn](../../gpu/README.md) with `sh gpu/prepare.sh` from the repository root. The Vulkan tests also run with Chromium SwiftShader by setting `VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json`.

```sh
cd gfx/svg/tests
silk run --backend=direct -O3
silk run --backend=llvm -O3
```

The adapted M0, M1 and M2 tests from `gfx/modules/tests/src` cover font-backed and fontless texture readback, LRU capacity, secure and host-supplied images, animation positions, epoch invalidation, hit testing, affine extrusion, typed filter rejection and the fallback slab. Additional checks exercise document replacement, text meshes, even-odd holes, overlapping regions and dashed strokes. M0 reads the baked texture directly. Composition over a 3D scene, hardware throughput and the original Silk performance parity remain unverified.
