# Graphics math and animation tracks

Add `math = { path = "../silk-modules/gfx_math" }` under `[dependencies]`. This package only needs [graphics_math](../graphics_math/). The CPU geometry, projections and timeline run without a window or GPU. The [example](../gfx/example/src/tracks.silk) exercises the package alias from a separate consumer.

~~~silk
import math { Timeline }
import std.mem { AllocRef }
import std.mem.layout { AllocError }

fn seek(a: AllocRef) -> Result<f32, AllocError> {
  var t = Timeline.make(a)
  var track = t.addTrack()
  try t.pushKey(track, 0, 10, .Linear)
  try t.pushKey(track, 1, 110, .Linear)
  return .Ok(t.evaluate(track, 0.2))
}
~~~

The [the original Silk timeline](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx/modules/math/src/timeline.silk) uses a provided allocator. Silk accepts one at construction. `addTrack` issues IDs starting at one. `clear` resets IDs and keeps the allocation. `sample` reports an inactive zero for an empty track, clamps to the first and last values outside the keyed span, and uses the earlier key's curve within it. For equal timestamps the first key is the incoming target and the last key determines the value at the timestamp.

Appending keys in track and time order enables logarithmic lookup with no index allocation. For interleaved or out-of-order input the evaluator scans in insertion order. Neither path allocates during a seek. [motion.Timeline](../motion/) retains its original caller-supplied storage and replace-on-duplicate behavior. It shares the curve implementations.

Matrices are column-major. `toMat4` returns a `Mat4` with a `v` array. `Quat`, `Transform` and `Transform2D` also expose `toMat4Array` for callers that want a fixed array. See [geometry and picking](../gfx/README.md) for conventions. The package exports a four-channel array version of `mixOklchLinearRgba` and the motion API retains its `std.color.Rgba` version.

## Poses and directions

Scenes, physics and games share these types. Space is right-handed with Y up and -Z forward. Lengths are metres, angles radians.

- `Vec3` has named directions (`Vec3.up()`, `Vec3.forward()`), componentwise `mul`, `div`, `min`, `max` and `abs`, `addScaled(b, s)` for `self + b * s`, and `reflect`, `project`, `angleTo` and `moveToward`.
- `Quat` stores `x, y, z, w`. `rotate` turns a vector, `mul` applies its right operand first. Build one with `fromAxisAngle`, `fromEuler`, `fromYawPitchRoll`, `between`, `fromBasis` or `lookRotation`. `integrate(angularVelocity, dt)` advances an orientation.
- `Transform` scales, then rotates, then translates. `fromPose` makes a rigid one. `mul`, `inverse`, `apply`, `applyInverse` and `lerp` work without a matrix. A parent with unequal scales and a turned child needs matrices, because a `Transform` cannot hold the shear.
- `Mat3` holds three columns, for inertia tensors and other linear maps.
