// Ever smaller pictures of the farthest depth, one behind the other in a buffer.
struct Step { fromWide: u32, fromHigh: u32, wide: u32, high: u32, before: u32, at: u32, pad0: u32, pad1: u32 }
@group(0) @binding(0) var<uniform> step_: Step;
@group(0) @binding(1) var depthMap: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> depths: array<f32>;

// The largest powers of two that fit into the picture. Every texel covers all pixels that it touches.
@compute @workgroup_size(8, 8) fn firstLevel(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= step_.wide || id.y >= step_.high) { return; }
  let from_ = vec2u(id.x * step_.fromWide / step_.wide, id.y * step_.fromHigh / step_.high);
  let to = vec2u(((id.x + 1u) * step_.fromWide + step_.wide - 1u) / step_.wide, ((id.y + 1u) * step_.fromHigh + step_.high - 1u) / step_.high);
  var far = 1.0;
  for (var y = from_.y; y < to.y; y++) {
    for (var x = from_.x; x < to.x; x++) { far = min(far, textureLoad(depthMap, vec2u(x, y), 0)); }
  }
  depths[id.y * step_.wide + id.x] = far;
}
@compute @workgroup_size(8, 8) fn nextLevel(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= step_.wide || id.y >= step_.high) { return; }
  let a = id.xy * 2u;
  let b = min(a + 1u, vec2u(step_.fromWide, step_.fromHigh) - 1u);
  let p = min(a, vec2u(step_.fromWide, step_.fromHigh) - 1u);
  let far = min(min(depths[step_.before + p.y * step_.fromWide + p.x], depths[step_.before + p.y * step_.fromWide + b.x]),
    min(depths[step_.before + b.y * step_.fromWide + p.x], depths[step_.before + b.y * step_.fromWide + b.x]));
  depths[step_.at + id.y * step_.wide + id.x] = far;
}
