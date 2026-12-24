# Retained 3D and 2D scenes

Add `scene = { path = "../silk-modules/gfx_scene" }` to the consumer's dependencies. [The picking example](../gfx/example/src/picking.silk) builds and loads an animated GLB, extracts a render view and casts a ray with no GPU or window. See [gfx](../gfx/README.md) for supported glTF attributes, animation channels and renderer integration.

- Use `Scene3D.nodeRow` for a copy of a node's cached transforms and parent index. The root parent sentinel is `0xffffffffU`. Call `updateWorldTransforms` first when you need the latest world values. Node slots are append-only.
- `Stage2D.group` borrows the sprites and cached draws. Make changes through the stage methods so transforms and opacity invalidate the cached draws.
- `BvhTree.build` captures a snapshot of world transforms and bounds. Rebuild after changing poses. `entry` and `node` expose individual records without copying the tree. Internal nodes have zero count, leaves have no children. The lookup derives the child indices from pre-order traversal.
- `Raycaster.castRay` returns an owned list. For repeated queries use `BvhTree.castRay` with a reusable hit vector. Both return hits in increasing distance order.

This package uses [gfx_math](../gfx_math/), [gfx_render](../gfx_render/), [textures](../gfx/textures/), [PNG](../png_codec/) and [JPEG](../jpeg/). Public types are shared with the existing `gfx` facade.

## Animation

[The mixer example](../gfx/example/src/mixer.silk) creates three clips without loading a file. Call `AnimationMixer.bind` to capture a node’s rest pose and get its channel index. Repeated bindings of the same node return that index. Supply strictly increasing times and packed values to `AnimSampler.make`. A clip can share one sampler across several channels. Add clips to `mixer.clips`.

`seek` samples a single clip, updates world transforms, applies morph weights and skins CPU geometry. Use the same scene and geometry on each call. Playback reuses pose storage and resets unanimated components to their captured values. Negative looping times wrap. To sample a loaded file directly, use `GltfAsset.seek`. The renderer owns GPU uploads. Clips do not crossfade.

`DeformableMesh` is the same type as `GltfGeometry`. Use `make` with a scene instance and triangle data, `addMorphTarget` with one displacement per vertex and `setSkin` with four joint indices and weights per vertex. The mesh owns copies of the data. Its positions, normals and bounds are refreshed in place on each seek. Use `morphTarget`, `baseWeights` and `morphWeights` to inspect the inputs and sampled output.

`CpuMeshData.unitCube()` and `CpuMeshData.plane(size)` return small value types without heap allocations. Keep each value alive while using its borrowed `cpuMesh()` view. The plane faces up and lies in XZ.
