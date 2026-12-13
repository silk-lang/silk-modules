# Gfx math and retained scenes

The CPU math layer from [Silk gfx/math](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx/modules/math/src), using [graphics.math](../graphics/math.vel) for square roots and angles. The timeline lives in [motion](../motion). Math uses value types and stack storage. Scenes and views reuse growable buffers backed by a caller-supplied allocator.

## Project a point and pick a box

```vel
import gfx as g { Vec3, Vec4, Ray, Aabb }

fn main() -> i32 {
  eye := Vec3.new(0.0, 0.0, 5.0);
  view := g.lookAtRh(eye, Vec3.zero(), Vec3.new(0.0, 1.0, 0.0));
  vp := g.mat4Mul(g.perspectiveRhZo(0.8, 1.0, 0.5, 50.0), view);
  clip := g.mat4MulVec4(vp, Vec4.new(0.0, 0.0, 0.0, 1.0));
  if (clip.z < 0.0 || clip.z > clip.w) return 1;

  inv := match g.mat4Inverse(vp) { .Some(v) => v, .None => { return 2; } };
  ray := match Ray.fromScreenNdc(0.0, 0.0, inv, false) {
    .Some(v) => v, .None => { return 3; }
  };
  box := Aabb.new(Vec3.splat(-1.0), Vec3.one());
  return match ray.intersectAabb(box) { .Some(_) => 0, .None => 4 };
}
```

- [Vectors and transforms](vector.vel) provide `Vec2`, `Vec3`, `Vec4`, `Quat`, `Transform` and `Transform2D`. Angles are radians. Quaternion interpolation follows the shorter arc. A model first scales, then rotates, then translates. A sprite rotates and scales around its anchor.
- [Projection](projection.vel) uses column-major `Mat4.v` with 16 `f32` entries. The right operand acts first. Cameras are right-handed and WebGPU depth spans zero to one. Use finite inputs, a vertical field of view between zero and π, a positive aspect, distinct positive perspective planes and a nonparallel camera up vector. Inversion uses pivoted elimination in `f64` and returns `.None` on a zero pivot or nonfinite result. The normal matrix falls back to identity on failure.
- [Bounds](bounds.vel) supports affine transforms of axis-aligned boxes and spheres, frustum culling, and ray intersections with boxes and triangles. A shear may enlarge a sphere beyond the longest column of the transform, so the scale bound uses the maximum absolute row sum of the Gram matrix. Screen picking accepts standard or reversed depth via the last argument to `Ray.fromScreenNdc`. A hit starting inside a box reports zero. The triangle test is two-sided and uses a fixed tolerance of 1e-6.

## Preparing frames

The [scene](scene.vel), [sprite stage](stage.vel), [raycaster](raycaster.vel) and [view](view.vel) port the CPU portions of [Silk gfx/scene](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx/modules/scene/src) and `gfx/render/src/view.silk`. Keep the allocator alive as long as any of the owned values. Import `Vec` from `std.collections.vec` when calling vector methods directly on a view.

- Create a `Scene3D.make(alloc)` and `RenderView.make(alloc, width, height)`. Set `scene.camera` to a perspective or orthographic `Camera3D`. Use `createNode` with local transforms. Node and material handles are local to the creating scene, with no deletion or slot reuse. `setParent` accepts parents created later, rejects cycles and detaches with `NodeHandle.invalid()`. Call `updateWorldTransforms()` before querying world matrices or instance bounds. A clean update returns immediately. A dirty update traverses the tree iteratively in linear time and recomputes only changed branches.
- Use `addMaterial`, `addMeshInstance` and `addLight` to populate the scene. The host supplies mesh and texture indices and generations. Use a zero generation for unbound resources. `extractView(true, &mut view)` updates transforms, culls hidden and out-of-frustum instances and writes camera data, the first eight lights and the PBR draw list. Passing false disables only the frustum check. Opaque and masked draws precede transparent draws, which sort back-to-front by squared distance with stable ties. Spotlights take the inner and outer cone cosines as one `Vec2`. `computeShadowViewProj` builds an orthographic light matrix around a focus point.
- `BvhTree.build(alloc, &mut scene)` snapshots visible instances after updating transforms. Rebuild after edits. Call `tree.castRay(ray, geometry, &mut hits)` with a reusable `Vec<RayHit>` and borrowed meshes indexed by instance geometry ID. A missing mesh gives an AABB hit. Indexed meshes yield the closest triangle per instance, skipping incomplete or out-of-range triples. Hits are nearest first.
- `Stage2D.make(alloc)` creates z-ordered sprite groups. Call `createGroup`, then `addSprite` or `addView3dSurface`. `extractSprites(&mut view)` replaces the sprites while preserving the 3D draws. Only changed visible groups rebuild cached draws. As in Silk, rotation affects sprite origins while the draw rectangles remain axis aligned.
- Allocation failures propagate through `Result`. Discard partially extracted frames on error.

[Tests](tests.vel) cover the M3a scene, picking and sprite cases, reverse parent ordering, cycle rejection, reparenting, transparent ordering, shadow matrices, lights, visibility and dirty caches. GPU submission, the render graph, glTF loading, PMREM, animation mixing, shader graphs and platform integration remain outside this CPU port.
