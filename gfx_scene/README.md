# Retained 3D and 2D scenes

Add `scene = { path = "../vel-modules/gfx_scene" }` to the consumer's dependencies. [The picking example](../gfx/example/src/picking.vel) builds and loads an animated GLB, extracts a render view and casts a ray with no GPU or window. See [gfx](../gfx/README.md) for supported glTF attributes, animation channels and renderer integration.

- Use `Scene3D.nodeRow` for a copy of a node's cached transforms and parent index. The root parent sentinel is `0xffffffffU`. Call `updateWorldTransforms` first when you need the latest world values. Node slots are append-only.
- `Stage2D.group` borrows the sprites and cached draws. Make changes through the stage methods so transforms and opacity invalidate the cached draws.
- `BvhTree.build` captures a snapshot of world transforms and bounds. Rebuild after changing poses. `entry` and `node` expose individual records without copying the tree. Internal nodes have zero count, leaves have no children. The lookup derives the child indices from pre-order traversal.
- `Raycaster.castRay` returns an owned list. For repeated queries use `BvhTree.castRay` with a reusable hit vector. Both return hits in increasing distance order.

This package uses [gfx_math](../gfx_math/), [gfx_render](../gfx_render/), [textures](../gfx/textures/), [PNG](../png_codec/) and [JPEG](../jpeg/). Public types are shared with the existing `gfx` facade. Vel keeps animation state in `GltfAsset`. The general animation mixer and editable animation-channel APIs are still open.
