// What Effects.pieces shows, in place of light and materials: every piece or triangle of a dense mesh in a colour of
// its own, and all else in grey. Comes behind mesh.wgsl.
// The corners that the GPU picked. Read like this and not as indices, a corner knows which triangle it belongs to.
@group(0) @binding(6) var<storage, read> denseCorners: array<u32>;

struct Bare {
  @invariant @builtin(position) position: vec4f,
  @location(0) world: vec3f, @location(1) normal: vec3f,
  @location(2) @interpolate(flat) piece: vec3f, @location(3) @interpolate(flat) triangle: vec3f,
  @location(4) @interpolate(linear) barycentric: vec3f,
}
fn stir(a: u32, b: u32) -> u32 {
  let s = (a ^ (b * 0x9e3779b9u)) * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
// A strong colour for any number. Some are light and some are dark, so neighbours of a similar hue still differ.
fn strongColor(n: u32) -> vec3f {
  let some = vec3f(vec3u(n, n >> 10u, n >> 20u) & vec3u(1023u, 1023u, 1023u)) / 1023.0;
  let hue = clamp(abs(fract(some.x + vec3f(0.0, 2.0, 1.0) / 3.0) * 6.0 - 3.0) - 1.0, vec3f(0.0), vec3f(1.0));
  return mix(vec3f(1.0), hue, 0.72 + 0.26 * some.y) * (0.3 + 0.6 * some.z);
}
fn detailColor(piece: u32) -> vec3f {
  let palette = array<vec3f, 7>(vec3f(1.0, 0.123, 0.015), vec3f(1.0, 0.49, 0.045),
    vec3f(0.48, 0.84, 0.16), vec3f(0.015, 0.77, 0.58), vec3f(0.012, 0.48, 1.0),
    vec3f(0.028, 0.16, 0.93), vec3f(0.036, 0.04, 0.46));
  var current = piece;
  for (var level = 0u; level < 6u; level++) {
    let offset = denseWords[current + 7u];
    if (offset == 0u) { return palette[level]; }
    let maker = current - offset;
    current = maker + denseWords[maker + 11u];
  }
  return palette[6];
}
@vertex fn pieceVertex(@builtin(vertex_index) vertex: u32) -> Bare {
  let index = denseCorners[vertex];
  let p = denseCorner(index);
  let it = denseSeen[index >> 8u];
  // Neither where the piece stands in the list nor where the thing does: both change from frame to frame.
  let piece = stir(it.y, objects[it.x].weights);
  let first = vertex - vertex % 3u;
  let corners = (denseCorners[first] & 255u) | ((denseCorners[first + 1u] & 255u) << 8u) | ((denseCorners[first + 2u] & 255u) << 16u);
  var cluster = strongColor(piece);
  if (eyeView.eye.w > 1.0) { cluster = detailColor(it.y); }
  let corner = vec3f(vec3u(vertex - first) == vec3u(0u, 1u, 2u));
  return Bare(p.position, p.world, p.normal, cluster, strongColor(stir(piece, corners)), corner);
}
// Soft light from above and from the camera, so that shapes are easy to read from every side.
fn softly(color: vec3f, normal: vec3f, world: vec3f) -> vec4f {
  let eye = normalize(frame.eye.xyz - world);
  let n = normalize(normal);
  let facing = select(-n, n, dot(n, eye) >= 0.0);
  let lit = dot(facing, normalize(eye + vec3f(0.3, 0.9, 0.2))) * 0.5 + 0.5;
  return vec4f(color * (0.08 + 0.98 * lit * lit * lit), 1.0);
}
@fragment fn pieceMain(in: Bare) -> @location(0) vec4f {
  // Triangles are flat, pieces are round.
  let flat_ = normalize(cross(dpdy(in.world), dpdx(in.world)) + vec3f(0.0, 1e-20, 0.0));
  let smooth_ = normalize(in.normal);
  let share = 1.0 - abs(eyeView.eye.w - 1.0);
  let normal = mix(smooth_, select(-flat_, flat_, dot(flat_, smooth_) >= 0.0), share);
  let width = max(fwidth(in.barycentric), vec3f(1e-6));
  let inside = smoothstep(vec3f(0.0), width * 0.86, in.barycentric);
  let wire = (1.0 - min(inside.x, min(inside.y, inside.z))) * (1.0 - smoothstep(0.13, 0.36, max(width.x, max(width.y, width.z))));
  let color = mix(in.piece * (1.0 - 0.66 * wire * step(1.0, eyeView.eye.w)), in.triangle, share);
  return softly(color, normal, in.world);
}
@fragment fn greyMain(in: Point) -> @location(0) vec4f { return softly(vec3f(0.2), in.normal, in.world); }
