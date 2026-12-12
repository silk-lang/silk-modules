# Gfx math

The CPU math layer from [Silk gfx/math](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx/modules/math/src), using [graphics.math](../graphics/math.vel) for square roots and angles. The timeline lives in [motion](../motion). All math here uses value types and stack storage.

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

The port covers the math primitives. Scene graphs, GPU submission and platform integration are separate upstream packages. See [tests.vel](tests.vel) for the nonuniform scale and culling checks from Silk's M3a fixtures, plus reverse depth, near-singular models, shear, anchoring and picking.
