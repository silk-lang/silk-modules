// Vertices and materials, shared by the shadow, depth and colour passes.
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> eyeView: View;
@group(0) @binding(2) var<storage, read> objects: array<Object>;
@group(0) @binding(3) var<storage, read> ids: array<u32>;
@group(0) @binding(4) var<storage, read> materials: array<Material>;
@group(0) @binding(5) var<storage, read> joints: array<vec4f>;
@group(0) @binding(6) var<storage, read> morphs: array<vec4f>;
@group(0) @binding(7) var tiled: sampler;
@group(1) @binding(0) var colorMap: texture_2d<f32>;
@group(1) @binding(1) var normalMap: texture_2d<f32>;
@group(1) @binding(2) var ormMap: texture_2d<f32>;
@group(1) @binding(3) var glowMap: texture_2d<f32>;

struct Corner {
  @location(0) position: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f,
  @location(3) tangent: vec4f, @location(4) color: vec4f,
  //SKIN @location(5) joint: vec4u, @location(6) weight: vec4f,
}
struct Point {
  @invariant @builtin(position) position: vec4f,
  @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f,
  @location(3) tangent: vec4f, @location(4) color: vec4f,
  @location(5) now: vec4f, @location(6) old: vec4f,
  @location(7) @interpolate(flat) id: u32,
}
fn place(a: vec4f, b: vec4f, c: vec4f, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(a, q), dot(b, q), dot(c, q)); }
fn aim(a: vec4f, b: vec4f, c: vec4f, p: vec3f) -> vec3f { return vec3f(dot(a.xyz, p), dot(b.xyz, p), dot(c.xyz, p)); }
fn aimNormal(a: vec3f, b: vec3f, c: vec3f, n: vec3f) -> vec3f { return cross(b, c) * n.x + cross(c, a) * n.y + cross(a, b) * n.z; }
fn swayed(p: vec3f, height: f32, amount: f32, time: f32) -> vec3f {
  if (amount <= 0.0) { return p; }
  let speed = length(frame.wind.xyz) + 0.001;
  let dir = frame.wind.xyz / speed;
  let gust = valueNoise(vec3f(p.xz * 0.12 - dir.xz * time * speed * 0.12, 0.0)) * 1.4;
  let flutter = sin(time * 5.0 + dot(p.xz, vec2f(3.1, 2.3))) * 0.18;
  return p + dir * (gust + flutter) * amount * height * height;
}
@vertex fn vertexMain(in: Corner, @builtin(instance_index) instance: u32, @builtin(vertex_index) vertex: u32) -> Point {
  let id = ids[instance];
  let o = objects[id];
  var position = in.position;
  var normal = in.normal;
  if (o.morphs != 0u) {
    // Both lists start with a row for their length: weights here, vertices there.
    let count = u32(joints[o.weights].x);
    let vertices = u32(morphs[o.morphs - 1u].x);
    for (var i = 0u; i < count; i++) {
      let w = joints[o.weights + 1u + i / 4u][i % 4u];
      if (w == 0.0) { continue; }
      let at = o.morphs + (i * vertices + vertex) * 2u;
      position += morphs[at].xyz * w;
      normal += morphs[at + 1u].xyz * w;
    }
  }
  var before = position;
  if ((o.flags & 1024u) != 0u) { before = joints[o.oldJoints + vertex].xyz; }
  var tangent = in.tangent.xyz;
  //SKIN {
  //SKIN   var a = vec4f(0.0); var b = vec4f(0.0); var c = vec4f(0.0);
  //SKIN   var d = vec4f(0.0); var e = vec4f(0.0); var f = vec4f(0.0);
  //SKIN   for (var i = 0u; i < 4u; i++) {
  //SKIN     let j = o.joints + in.joint[i] * 3u;
  //SKIN     let k = o.oldJoints + in.joint[i] * 3u;
  //SKIN     let w = in.weight[i];
  //SKIN     a += joints[j] * w; b += joints[j + 1u] * w; c += joints[j + 2u] * w;
  //SKIN     d += joints[k] * w; e += joints[k + 1u] * w; f += joints[k + 2u] * w;
  //SKIN   }
  //SKIN   before = place(d, e, f, position);
  //SKIN   position = place(a, b, c, position);
  //SKIN   normal = aim(a, b, c, normal);
  //SKIN   tangent = aim(a, b, c, tangent);
  //SKIN }
  var world = place(o.now0, o.now1, o.now2, position);
  var old = place(o.old0, o.old1, o.old2, before);
  // Columns of the matrix, for a normal that survives uneven scale.
  var x = vec3f(o.now0.x, o.now1.x, o.now2.x);
  var y = vec3f(o.now0.y, o.now1.y, o.now2.y);
  var z = vec3f(o.now0.z, o.now1.z, o.now2.z);
  if ((o.flags & 384u) != 0u) {
    // Turned to the camera.
    var up = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
    if ((o.flags & 256u) != 0u) { up = vec3f(0.0, 1.0, 0.0); }
    let back = vec3f(frame.view[0].z, frame.view[1].z, frame.view[2].z);
    let right = normalize(cross(up, back) + vec3f(1e-6, 0.0, 0.0));
    x = right * length(x);
    y = up * length(y);
    z = cross(right, up) * length(z);
    world = vec3f(o.now0.w, o.now1.w, o.now2.w) + x * position.x + y * position.y + z * position.z;
    old = world + vec3f(o.old0.w - o.now0.w, o.old1.w - o.now1.w, o.old2.w - o.now2.w);
  }
  let height = max(in.position.y, 0.0);
  world = swayed(world, height, o.sway, frame.eye.w);
  old = swayed(old, height, o.sway, frame.eye.w - 0.0166);
  var out: Point;
  out.position = eyeView.viewProj * vec4f(world, 1.0);
  out.world = world;
  let flip = select(1.0, -1.0, dot(cross(x, y), z) < 0.0);
  out.normal = normalize(aimNormal(x, y, z, normal)) * flip;
  out.tangent = vec4f(x * tangent.x + y * tangent.y + z * tangent.z, in.tangent.w * flip);
  out.uv = in.uv;
  out.color = in.color * unpack4x8unorm(o.tint);
  out.now = frame.steadyViewProj * vec4f(world, 1.0);
  out.old = frame.prevViewProj * vec4f(old, 1.0);
  out.id = id;
  return out;
}

struct Surface {
  color: vec3f, alpha: f32,
  normal: vec3f, metal: f32,
  smoothNormal: vec3f, rough: f32,
  glow: vec3f, occlusion: f32,
  tangent: vec3f, coat: f32,
  world: vec3f, transmit: f32,
}
struct Texel { color: vec4f, orm: vec3f, glow: vec3f, normal: vec3f }
fn sampleAll(m: Material, uv: vec2f, dx: vec2f, dy: vec2f) -> Texel {
  var t = Texel(vec4f(1.0), vec3f(1.0), vec3f(1.0), vec3f(0.0, 0.0, 1.0));
  // Textures as sharp as the finished picture, whose missing pixels come from earlier frames.
  let fine = frame.size.x * frame.whole.z;
  t.color = textureSampleGrad(colorMap, tiled, uv, dx * fine, dy * fine);
  t.orm = textureSampleGrad(ormMap, tiled, uv, dx * fine, dy * fine).rgb;
  t.glow = textureSampleGrad(glowMap, tiled, uv, dx * fine, dy * fine).rgb;
  let n = textureSampleGrad(normalMap, tiled, uv, dx * fine, dy * fine).xy * 2.0 - 1.0;
  t.normal = vec3f(n * m.normals, sqrt(max(1.0 - dot(n, n), 0.0)));
  return t;
}
fn surfaceAt(in: Point, front: bool) -> Surface {
  let o = objects[in.id];
  let m = materials[o.material];
  var s: Surface;
  let facing = select(-1.0, 1.0, front || (m.bits & 16u) == 0u);
  let n = normalize(in.normal) * facing;
  s.smoothNormal = n;
  s.world = in.world;
  var t: Texel;
  // Slopes have to be known before the paths split.
  let slopeX = dpdx(in.world);
  let slopeY = dpdy(in.world);
  let uvX = dpdx(in.uv);
  let uvY = dpdy(in.uv);
  if ((m.bits & 64u) != 0u) {
    // Three flat projections, mixed by where the surface points.
    var w = pow(abs(n), vec3f(6.0));
    w /= w.x + w.y + w.z;
    let size = vec3f(m.uv.x, m.uv.y, m.uv.x);
    let px = slopeX * size;
    let py = slopeY * size;
    let p = in.world * size + vec3f(m.uv.z, m.uv.w, m.uv.z);
    let a = sampleAll(m, p.zy, px.zy, py.zy);
    let b = sampleAll(m, p.xz, px.xz, py.xz);
    let c = sampleAll(m, p.xy, px.xy, py.xy);
    t.color = a.color * w.x + b.color * w.y + c.color * w.z;
    t.orm = a.orm * w.x + b.orm * w.y + c.orm * w.z;
    t.glow = a.glow * w.x + b.glow * w.y + c.glow * w.z;
    let bump = vec3f(0.0, a.normal.y, a.normal.x) * w.x + vec3f(b.normal.x, 0.0, b.normal.y) * w.y + vec3f(c.normal.x, c.normal.y, 0.0) * w.z;
    s.normal = normalize(n + bump);
    s.tangent = basis(n)[0];
  } else {
    t = sampleAll(m, in.uv * m.uv.xy + m.uv.zw, uvX * m.uv.xy, uvY * m.uv.xy);
    let raw = in.tangent.xyz - n * dot(in.tangent.xyz, n);
    if (dot(raw, raw) > 1e-10) { s.tangent = normalize(raw); } else { s.tangent = basis(n)[0]; }
    let bitangent = cross(n, s.tangent) * in.tangent.w;
    s.normal = normalize(s.tangent * t.normal.x + bitangent * t.normal.y + n * max(t.normal.z, 0.05));
  }
  s.color = m.color.rgb * in.color.rgb * t.color.rgb;
  s.alpha = m.color.a * in.color.a * t.color.a;
  s.metal = saturate1(m.metal * t.orm.b);
  s.rough = m.rough * t.orm.g;
  s.occlusion = t.orm.r;
  s.glow = m.glow * t.glow;
  s.coat = m.coat;
  s.transmit = m.transmit;
  //CUSTOM custom(&s, m.custom);
  // Normals that change within a pixel would sparkle. Roughness hides it.
  let dx = dpdx(s.normal);
  let dy = dpdy(s.normal);
  let spread = min(0.5 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  s.rough = clamp(sqrt(sqrt(min(pow(max(s.rough, 0.0), 4.0) + spread, 1.0))), 0.03, 1.0);
  return s;
}

struct Depths { @location(0) normal: vec4f, @location(1) motion: vec2f }
@fragment fn depthMain(in: Point, @builtin(front_facing) front: bool) -> Depths {
  let s = surfaceAt(in, front);
  let m = materials[objects[in.id].material];
  if (m.mode == 1u && s.alpha < m.cutoff) { discard; }
  let now = in.now.xy / in.now.w;
  let old = in.old.xy / in.old.w;
  return Depths(vec4f(s.normal, s.rough), (now - old) * vec2f(0.5, -0.5));
}
@fragment fn shadowCutout(in: Point) {
  let m = materials[objects[in.id].material];
  let a = textureSample(colorMap, tiled, in.uv * m.uv.xy + m.uv.zw).a * m.color.a * in.color.a;
  if (a < m.cutoff) { discard; }
}
