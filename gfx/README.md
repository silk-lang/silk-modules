# Gfx math and retained scenes

The [WebGL 2 backend](webgl/README.md) renders indexed meshes and fullscreen passes from Silk WebAssembly. The [meshopt decoder](meshopt/README.md) unpacks compressed vertex and triangle streams into caller-provided buffers.

The CPU math layer from [the original Silk gfx/math](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx/modules/math/src), using [graphics.math](../graphics/math.silk) for square roots and angles. The timeline lives in [motion](../motion). Math uses value types and stack storage. Scenes and views reuse growable buffers backed by a caller-supplied allocator.

The [standalone math package](../gfx_math/) includes these CPU types and the owned keyframe timeline. The [scene](../gfx_scene/) and [render](../gfx_render/) packages share these types. Existing `gfx` imports stay available.

## Project a point and pick a box

```silk
import gfx as g { Vec3, Vec4, Ray, Aabb }

fn main() -> i32 {
  var eye = Vec3.new(0.0, 0.0, 5.0)
  var view = g.lookAtRh(eye, Vec3.zero(), Vec3.new(0.0, 1.0, 0.0))
  var vp = g.mat4Mul(g.perspectiveRhZo(0.8, 1.0, 0.5, 50.0), view)
  var clip = g.mat4MulVec4(vp, Vec4.new(0.0, 0.0, 0.0, 1.0))
  if (clip.z < 0.0 || clip.z > clip.w) return 1

  var inv = match g.mat4Inverse(vp) { .Some(v) => v, .None => { return 2 } }
  var ray = match Ray.fromScreenNdc(0.0, 0.0, inv, false) {
    .Some(v) => v, .None => { return 3 }
  }
  var box = Aabb.new(Vec3.splat(-1.0), Vec3.one())
  return match ray.intersectAabb(box) { .Some(_) => 0, .None => 4 }
}
```

- [Vectors and transforms](vector.silk) provide `Vec2`, `Vec3`, `Vec4`, `Quat`, `Transform` and `Transform2D`. Angles are radians. Quaternion interpolation follows the shorter arc. A model first scales, then rotates, then translates. A sprite rotates and scales around its anchor.
- [Projection](projection.silk) uses column-major `Mat4.v` with 16 `f32` entries. The right operand acts first. Cameras are right-handed and WebGPU depth spans zero to one. Use finite inputs, a vertical field of view between zero and π, a positive aspect, distinct positive perspective planes and a nonparallel camera up vector. Inversion expands cofactors in `f64` and returns `.None` for a zero determinant or a nonfinite result. Unlike the original Silk it has no determinant threshold, so small invertible transforms still invert. The normal matrix of an affine transform uses the original Silk's single precision arithmetic and falls back to identity on failure. `slerp` uses the original Silk's single precision weights.
- [Bounds](bounds.silk) supports affine transforms of axis-aligned boxes and spheres, frustum culling, and ray intersections with boxes and triangles. A shear may enlarge a sphere beyond the longest column of the transform, so the scale bound uses the maximum absolute row sum of the Gram matrix. Screen picking accepts standard or reversed depth via the last argument to `Ray.fromScreenNdc`. A hit starting inside a box reports zero. The triangle test is two-sided and uses a fixed tolerance of 1e-6.

## Preparing frames

The [scene](../gfx_scene/scene.silk), [sprite stage](../gfx_scene/stage.silk), [raycaster](../gfx_scene/raycaster.silk) and [view](../gfx_render/view.silk) port the CPU portions of [the original Silk gfx/scene](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx/modules/scene/src) and `gfx/render/src/view.silk`. Keep the allocator alive as long as any of the owned values. Import `Vec` from `std.collections.vec` when calling vector methods directly on a view.

- Create a `Scene3D.make(alloc)` and `RenderView.make(alloc, width, height)`. Set `scene.camera` to a perspective or orthographic `Camera3D`. Use `createNode` with local transforms. Node and material handles are local to the creating scene, with no deletion or slot reuse. `setParent` accepts parents created later, rejects cycles and detaches with `NodeHandle.invalid()`. Call `updateWorldTransforms()` before querying world matrices or instance bounds. A clean update returns immediately. A dirty update traverses the tree iteratively in linear time and recomputes only changed branches.
- Use `addMaterial`, `addMeshInstance` and `addLight` to populate the scene. The host supplies mesh and texture indices and generations. Use a zero generation for unbound resources. `extractView(true, &mut view)` updates transforms, culls hidden and out-of-frustum instances and writes camera data, the first eight lights and the PBR draw list. Passing false disables only the frustum check. Opaque and masked draws precede transparent draws, which sort back-to-front by squared distance with stable ties. Spotlights take the inner and outer cone cosines as one `Vec2`. `computeShadowViewProj` builds an orthographic light matrix around a focus point.
- `BvhTree.build(alloc, &mut scene)` snapshots visible instances after updating transforms. Rebuild after edits. Call `tree.castRay(ray, geometry, &mut hits)` with a reusable `Vec<RayHit>` and borrowed meshes indexed by instance geometry ID. A missing mesh gives an AABB hit. Indexed meshes yield the closest triangle per instance, skipping incomplete or out-of-range triples. Hits are nearest first.
- `Stage2D.make(alloc)` creates z-ordered sprite groups. Call `createGroup`, then `addSprite` or `addView3dSurface`. `extractSprites(&mut view)` replaces the sprites while preserving the 3D draws. Only changed visible groups rebuild cached draws. As in the original Silk, rotation affects sprite origins while the draw rectangles remain axis aligned.
- Allocation failures propagate through `Result`. Discard partially extracted frames on error.

[Tests](tests.silk) cover the M3a scene, picking and sprite cases, reverse parent ordering, cycle rejection, reparenting, transparent ordering, shadow matrices, lights, visibility and dirty caches.

## Loading and animating glTF

[The glTF 2.0 loader](../gfx_scene/gltf.silk) adapts the original Silk `scene/src/gltf.silk` and `animation.silk` to a CPU scene. Call `loadGlb(alloc, bytes)` or `loadGltfJson(alloc, json, buffers)`. Supply external buffers by glTF buffer index, including empty placeholders for embedded data URIs. The owned result contains the scene, node handles in file order, selected scene roots, geometries, images and clips. All mesh nodes populate the scene even if the file has several alternative scenes. Each mesh handle indexes a geometry and each texture handle indexes a decoded image. As in the original Silk, base color images stay premultiplied and images used only as data maps hold straight alpha, shown by `premultiplied`. `materials` lists the scene material handles in file order. Upload these to your renderer separately.

- Triangle primitives accept indices or sequential vertices, normalized and interleaved attributes, normals, tangents and UV set zero. Missing normals are generated from area-weighted faces. Nodes support local TRS or a decomposable affine matrix. PBR and unlit materials support PNG and JPEG images in buffer views or base64 URIs.
- Call `asset.seek(clipIndex, seconds, looping)` for deterministic playback. Each seek resets local transforms and morph weights, samples STEP, LINEAR or CUBICSPLINE channels, applies additive morph deltas and four-influence skinning, then refreshes bounds. `asset.seekLayered` follows the original Silk instead: nodes the clip does not animate keep their current pose, so seeking one clip after another layers them. Morph weights still restart from their defaults. After manual joint edits call `asset.updateDeformation()`. Both operations use preallocated storage and return false for a noninvertible skinned mesh transform. Rebuild the BVH after animation and use each geometry's `cpuMesh()` for triangle picking.
- Keep the asset's vectors and handles intact. The loader targets trusted files. Sparse accessors, compressed geometry, other primitive modes, additional UV and joint sets, glTF cameras, lights and most extensions are outside this subset. The loader does no network or file I/O. An image with an external URI loads empty and its textures stay unbound, as in the original Silk.

Call [`buildSampleSkinnedTowerGlb(alloc)`](../gfx_scene/tower.silk) for an owned in-memory GLB with the original two joints, morph target, checker and animation. It writes into one allocation and needs no filesystem. Its PNG uses Silk's sRGB encoder, so compare decoded data and poses across encoders.

Run `silk task check gfx both` and `silk task optimized gfx both` from the repository root. Tests load both the generated asset and [the independent tower fixture](fixtures/skinned-tower.glb) and repeat M3b Gate 15's upright and bent ray casts, cube and tower poses, reverse seek and base64 triangle normals. [The curve fixture](fixtures/curve.gltf) takes a buffer constructed by the test and checks cubic tangent scaling, stepped scale, mirrored matrix decomposition and short buffer rejection.

## Planning render passes

[RenderGraph](../gfx_render/graph.silk) owns the pass descriptions and scratch buffers. Import the surface and external textures, declare transient targets, then append passes with `RenderPass.make(kind, target)` or `RenderPass.image(kind, input, target)`. Add explicit dependencies with `addEdge(before, after)` using zero-based pass indices. [The graph tests](graph_checks.silk) show a complete UI, shadow, scene, bloom, tone mapping and FXAA sequence.

Use `validateForBackend(backend, views)` to check formats, target handles, duplicate encoders, dependencies and backend restrictions. Validation adds implicit dependencies for target writes and sampled textures. After success, `passOrder()` returns borrowed indices in execution order, breaking ties by insertion index. Revalidate after edits. Call `clear()` to reuse storage. `GfxRenderer` in [gfx_render](../gfx_render/README.md#rendering-a-graph) executes a validated graph on WebGPU, including every postprocessing pass. Other hosts can translate the order into their own commands.

## Grouping instances

[Geometry](geometry.silk) builds indexed meshes with position, normal, UV and tangent attributes. `createPrimitiveMegaMesh(alloc)` combines four levels of detail for each sphere, box, plane, torus, cylinder and cone. Indices are local to each slice, so apply its base vertex when drawing.

Use [DrawList](instances.silk) to group instances by material variant (0–15), geometry and projected error. Pass up to three light matrices to `compileDrawList` for independent shadow culling. An instance with `textSlot` in 1–8 uses caller-supplied geometry and bypasses culling. For each group below `GROUP_COUNT`, `draw` returns optional indexed indirect arguments. Use the range starting at `firstInstance` in `visibleIds`. Mask out `NON_UNIFORM_BIT` to get the input instance index. When set, the normal transform needs to account for nonuniform scaling. Reuse a draw list across frames to retain temporary storage.

## Independent packages

The following packages use only the Silk standard library. The [example project](example/silk.toml) imports all three by path. Run `silk run` from `gfx/example`. The same symbols are available from `import gfx`.

- [gfx_frame_dag](frame_dag/mod.silk) tracks dependencies between retained surfaces. Insert both endpoints before adding an edge. Call `topologicalOrder` after structural edits, then `propagateDirty` with that order for incremental updates. Adding an edge that would form a cycle returns `SurfaceCycle` and leaves the graph intact. [Tests](dag_checks.silk) cover rewiring and a thousand-node chain.
- [gfx_textures](textures/mod.silk) generates a studio environment mip chain and handles IEEE binary16 conversion. KTX2 supports uncompressed 2D RGBA8 UNORM, RGBA8 sRGB and RGBA16F. EXR supports single-part uncompressed scanlines, decoding UINT, HALF and FLOAT channels and encoding HALF RGBA. [Tests](texture_checks.silk) include all 65,536 half patterns and file round trips.
- [gfx_shader_graph](shader_graph/mod.silk) validates a typed expression graph and emits WGSL for unlit and PBR materials. The generated shaders use a single texture and sampler regardless of slot. [Tests](shader_checks.silk) compare generated source against the Fresnel fixture and reject malformed graphs. The separate [GPU suite](../gpu) also compiles and executes the fixture.

## Native scene rendering

The [native scene bridge](renderer.silk) is available as `gfxRenderer` through the package facade. Use [the WebGPU preparation instructions](../gpu/README.md) before running it. The [GPU example](../gpu/main.silk) compiles shader graphs and renders a sphere and a skinned glTF model. The direct-file math and scene tests remain display-free.

Upload a `GpuMesh` once from indexed `PbrVertex` slices. Use `packGeometry` with reusable staging storage for glTF meshes. Absent UVs default to zero and absent tangents use a perpendicular to the normal. After animation, repack the vertices and call `mesh.update` to preserve the index buffer. Compile a `ScenePipeline` for the target color format, and create one `SceneObject` per independent uniform block. Supply a texture view and sampler only for graphs with a texture node.

Create a depth attachment with `scenePass` and reuse it while the target dimensions remain unchanged. Extract a `RenderView`, build each object's `Uniforms.fromView` from its draw, time and light vector, then update the object and submit its draw with the others in the pass. Materials are selected by the caller through shader graphs. Automatic glTF material translation and multi-light shadow passes remain outstanding. For full render-graph execution use `GfxRenderer`.

## Frame packets and UI canvases

The [engine](engine/README.md) consumes SK3D v1 frame packets, picks transformed primitives, groups visible instances, and renders to a [SilkUI canvas target](ui_bridge/README.md). Both packages use path dependencies on the graphics facade and WebGPU packages in this repository. See the [standalone example](engine/example/main.silk) for an end-to-end rendering and readback test.
