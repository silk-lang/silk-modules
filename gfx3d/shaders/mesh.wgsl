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

// For dense meshes, in the place of two of the lists above: the pieces that were picked, and what is in them.
@group(0) @binding(3) var<storage, read> denseSeen: array<vec4u>;
@group(0) @binding(5) var<storage, read> denseWords: array<u32>;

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
  return densePoint(id, world, old, mat3x3f(x, y, z), normal, vec4f(tangent, in.tangent.w), in.uv, in.color);
}
fn densePoint(id: u32, world: vec3f, old: vec3f, m: mat3x3f, normal: vec3f, tangent: vec4f, uv: vec2f, color: vec4f) -> Point {
  var out: Point;
  out.position = eyeView.viewProj * vec4f(world, 1.0);
  out.world = world;
  let flip = select(1.0, -1.0, dot(cross(m[0], m[1]), m[2]) < 0.0);
  out.normal = normalize(aimNormal(m[0], m[1], m[2], normal)) * flip;
  out.tangent = vec4f(m * tangent.xyz, tangent.w * flip);
  out.uv = uv;
  out.color = color * unpack4x8unorm(objects[id].tint);
  out.now = frame.steadyViewProj * vec4f(world, 1.0);
  out.old = frame.prevViewProj * vec4f(old, 1.0);
  out.id = id;
  return out;
}
// The index tells the piece and the vertex in it.
fn denseCorner(index: u32) -> Point {
  let it = denseSeen[index >> 8u];
  let o = objects[it.x];
  let v = it.y - denseWords[it.y + 11u] + denseWords[it.y + denseWords[it.y + 8u] + (index & 255u)];
  let position = vec3f(bitcast<f32>(denseWords[v]), bitcast<f32>(denseWords[v + 1u]), bitcast<f32>(denseWords[v + 2u]));
  let side = denseWords[v + 6u];
  var tangent = vec4f(0.0, 0.0, 0.0, 1.0);
  if (side != 0x80008000u) { tangent = vec4f(fieldUnfolded(unpack2x16snorm(side & 0xfffffffeu)), select(1.0, -1.0, (side & 1u) != 0u)); }
  let m = transpose(mat3x3f(o.now0.xyz, o.now1.xyz, o.now2.xyz));
  return densePoint(it.x, place(o.now0, o.now1, o.now2, position), place(o.old0, o.old1, o.old2, position), m,
    fieldUnfolded(unpack2x16snorm(denseWords[v + 3u])), tangent, vec2f(bitcast<f32>(denseWords[v + 4u]), bitcast<f32>(denseWords[v + 5u])), unpack4x8unorm(denseWords[v + 7u]));
}
@vertex fn denseVertex(@builtin(vertex_index) index: u32) -> Point { return denseCorner(index); }

struct Surface {
  color: vec3f, alpha: f32,
  normal: vec3f, metal: f32,
  smoothNormal: vec3f, rough: f32,
  glow: vec3f, occlusion: f32,
  tangent: vec3f, coat: f32,
  world: vec3f, transmit: f32,
  // Of cloth: how much brighter a thread is than others, the slopes of warp and weft, the share of the warp.
  weave: vec4f,
  // Light that the threads next to a point of cloth keep from it.
  hidden: f32,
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
// A number for a piece of warp and one for a piece of weft. Pieces next to each other start at different places.
fn threadsAt(p: vec2f) -> vec2f {
  let i = floor(p);
  let warp = vec2f(i.x, floor(p.y * 0.55 + hash12(vec2f(i.x, 3.0)) * 17.0));
  let weft = vec2f(floor(p.x * 0.55 + hash12(vec2f(i.y, 8.0)) * 17.0), i.y);
  return vec2f(hash12(warp), hash12(weft + 91.0)) - 0.5;
}
// Creases and threads of cloth, from UVs in metres. `wide` is the size of a pixel.
fn weaveAt(s: ptr<function, Surface>, m: Material, uv: vec2f, wide: f32, turn: f32, front: bool) {
  let n = (*s).normal;
  let share = select(1.0 - m.cloth.y, m.cloth.y, front);
  (*s).weave = vec4f(0.0, 0.0, 0.0, share);
  // A mesh without UVs has no places for threads.
  if (wide < 1e-7) { return; }
  let weft = normalize((*s).tangent - n * dot((*s).tangent, n));
  let warp = cross(n, weft) * turn;
  // Cloth is never quite flat. Shallow dents, longer along the warp.
  var slope = vec2f(0.0);
  var size = 0.045;
  var strength = 0.11;
  for (var i = 0; i < 4; i++) {
    let seen = saturate1(size / (wide * 3.0) - 0.5);
    if (seen > 0.0) {
      let stretch = vec2f(1.0 / size, 0.45 / size);
      slope += (slopeNoise(uv * stretch + f32(i) * 7.3).yz * vec2f(1.0, 0.45)) * (seen * strength);
    }
    size *= 0.4;
    strength *= 0.55;
  }
  slope *= m.cloth.z;
  (*s).normal = normalize(n - weft * slope.x - warp * slope.y);
  // Threads differ a little. Seen from far, only the difference between groups of them is left.
  let p = uv * m.cloth.x;
  let level = log2(max(wide * m.cloth.x * 2.0, 1.0));
  let coarse = exp2(floor(level));
  let step_ = fract(level);
  let a = threadsAt(p / coarse);
  let b = threadsAt(p / (coarse * 2.0));
  let grain = mix(a, b, step_) * exp2(-0.7 * level) * m.yarn.z;
  var w = vec4f(mix(grain.y, grain.x, share), grain * (m.yarn.y * 0.4), share);
  // Close up: which thread is on top, how it bows on the way to the next crossing, and the gap next to it.
  let near = saturate1(1.5 - wide * m.cloth.x * 2.5);
  if (near > 0.0) {
    let every = clamp(round(1.0 / max(1.0 - max(share, 1.0 - share), 0.05)), 2.0, 12.0);
    let skip = select(select(1.0, 2.0, every > 4.0), 3.0, every > 7.0);
    let long = share >= 0.5;
    let q = select(p.yx, p, long);
    let cell = floor(q);
    let along = fract((cell.y + cell.x * skip) / every) * every + fract(q.y);
    let under = along < 1.0;
    let bow = select((along - 1.0) / (every - 1.0) * 2.0 - 1.0, fract(q.x) * 2.0 - 1.0, under);
    let round_ = select(fract(q.x), fract(q.y), under) * 2.0 - 1.0;
    let dark = 1.0 - 0.55 * pow(abs(round_), 4.0) - 0.25 * pow(abs(bow), 6.0);
    let tilt = -bow * bow * bow * m.yarn.y * 1.5;
    let top = select(f32(long), f32(!long), under);
    w = mix(w, vec4f(w.x + dark - 0.85, w.y + tilt * top, w.z + tilt * (1.0 - top), mix(share, top, 0.85)), near);
  }
  // Closer still, a thread is round and made of fibres that wind around it.
  let closer = saturate1(1.4 - wide * m.cloth.x * 6.0);
  if (closer > 0.0 && m.cloth.y <= 1.0) {
    let every = clamp(round(1.0 / max(1.0 - max(share, 1.0 - share), 0.05)), 2.0, 12.0);
    let skip = select(select(1.0, 2.0, every > 4.0), 3.0, every > 7.0);
    let long = share >= 0.5;
    let q = select(p.yx, p, long);
    let cell = floor(q);
    let along = fract((cell.y + cell.x * skip) / every) * every + fract(q.y);
    let under = along < 1.0;
    let isWarp = long != under;
    // Across the thread on top and along it, both from -1 to 1.
    let across = select(fract(q.x), fract(q.y), under) * 2.0 - 1.0;
    let ahead = select((along - 1.0) / (every - 1.0), fract(q.x), under) * 2.0 - 1.0;
    let which = select(cell.x, cell.y + 57.0, under);
    let where_ = select(q.y, q.x, under);
    // Where it dives under the next thread, that one presses it together.
    let slim = 1.03 - 0.16 * pow(abs(ahead), 4.0) + 0.1 * (hash12(vec2f(which, 21.0)) - 0.5);
    let side = across / slim;
    let turn = asin(clamp(side, -0.98, 0.98));
    let strand = turn * 5.5 + where_ * 2.6 + hash12(vec2f(which, 4.0)) * 9.0 + 0.5 * sin(where_ * 1.7 + which);
    let one = hash12(vec2f(floor(strand), which)) - 0.5;
    let bump = fract(strand) * 2.0 - 1.0;
    let edge = smoothstep(1.02, 0.86, abs(side));
    let deep = (1.0 - 0.45 * pow(abs(bump), 5.0)) * mix(0.25, 1.0, edge) * (1.0 - 0.3 * pow(abs(ahead), 5.0));
    let lean = clamp(side * 0.75 + bump * 0.4, -0.95, 0.95);
    let over = select(weft, warp, isWarp);
    let aside = select(warp, weft, isWarp);
    let tilt = -ahead * (0.35 + 0.35 * ahead * ahead) + 0.12 * one;
    let top = select(0.0, 1.0, isWarp);
    (*s).normal = normalize(mix((*s).normal, normalize((*s).normal + aside * (lean / sqrt(1.0 - lean * lean))), closer));
    w = mix(w, vec4f(0.35 * one, tilt * top, tilt * (1.0 - top), top), closer);
    (*s).hidden = (1.0 - deep) * closer;
  }
  if (m.cloth.y > 1.0) { w = vec4f(grain.x, 0.0, 0.0, 1.0); }
  (*s).weave = w;
  (*s).tangent = weft;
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
  if (m.cloth.x > 0.0) {
    let wide = max(length(uvX * m.uv.xy), length(uvY * m.uv.xy)) * frame.size.x * frame.whole.z;
    var weaveUV = in.uv * m.uv.xy + m.uv.zw;
    if (m.weaveAngle != 0.0) {
      let along = cos(m.weaveAngle);
      let across = sin(m.weaveAngle);
      weaveUV = vec2f(along * weaveUV.x - across * weaveUV.y, across * weaveUV.x + along * weaveUV.y);
      let bitangent = cross(n, s.tangent) * (in.tangent.w * facing);
      s.tangent = s.tangent * along - bitangent * across;
    }
    weaveAt(&s, m, weaveUV, wide, in.tangent.w, front);
  }
  //CUSTOM custom(&s, m.custom);
  // Normals that change within a pixel would sparkle. Roughness hides it.
  let dx = dpdx(s.normal);
  let dy = dpdy(s.normal);
  let spread = min(0.5 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  s.rough = clamp(sqrt(sqrt(min(pow(max(s.rough, 0.0), 4.0) + spread, 1.0))), 0.03, 1.0);
  return s;
}

// Thin cloth is mostly holes. Which pixels it leaves out changes every frame, so what is behind shows evenly.
// Seen at a slant the threads cover more.
fn missing(m: Material, s: Surface, pixel: vec2f) -> bool {
  if (m.mode != 1u) { return false; }
  if (m.cloth.w <= 0.0) { return s.alpha < m.cutoff; }
  let ray = frame.eye.xyz - s.world;
  let slant = max(abs(dot(s.smoothNormal, normalize(ray))), 0.12);
  let layer = floor(length(ray) * 40.0);
  return 1.0 - s.alpha * (1.0 - pow(m.cloth.w, 1.0 / slant)) > noiseAt(pixel + layer * vec2f(5.0, 11.0), frame.jitter.z);
}
struct Depths { @location(0) normal: vec4f, @location(1) motion: vec2f }
@fragment fn depthMain(in: Point, @builtin(front_facing) front: bool) -> Depths {
  let s = surfaceAt(in, front);
  let m = materials[objects[in.id].material];
  if (missing(m, s, in.position.xy)) { discard; }
  let now = in.now.xy / in.now.w;
  let old = in.old.xy / in.old.w;
  return Depths(vec4f(s.normal, s.rough), (now - old) * vec2f(0.5, -0.5));
}
fn slabDistance(thickness: f32, ior: f32, cosine: f32) -> f32 {
  return thickness / sqrt(1.0 - (1.0 - cosine * cosine) / (ior * ior));
}
fn slabTransmission(absorb: vec4f, path: f32) -> vec3f {
  if (path <= 0.0 || absorb.w <= 0.0) { return vec3f(1.0); }
  let passes = absorb.rgb > vec3f(0.0);
  let tint = select(vec3f(1.0), absorb.rgb, passes);
  return select(vec3f(0.0), pow(tint, vec3f(path / absorb.w)), passes);
}
// The share of light that glass holds back. Solid glass bends light away from its rims, so they are dark.
fn heldBack(m: Material, in: Point, a: vec4f) -> f32 {
  let p = eyeView.viewProj;
  let c = p * vec4f(in.world, 1.0);
  let w = vec3f(p[0].w, p[1].w, p[2].w);
  let ray = cross(vec3f(p[0].x, p[1].x, p[2].x) - w * (c.x / c.w), vec3f(p[0].y, p[1].y, p[2].y) - w * (c.y / c.w));
  let slant = 1.0 - saturate1(abs(dot(normalize(in.normal), normalize(ray))));
  var color = a.rgb;
  if (m.slab > 0.0) { color *= slabTransmission(m.absorb, slabDistance(m.thick, m.ior, 1.0 - slant)); }
  else if (m.absorb.w > 0.0) { color *= pow(max(m.absorb.rgb, vec3f(1e-4)), vec3f(m.thick / m.absorb.w)); }
  let through = m.transmit * (1.0 - m.metal) * luma(color) * 0.92;
  return 1.0 - through * (1.0 - pow(slant, select(5.0, 2.5, m.thick > 0.0)));
}
@fragment fn shadowCutout(in: Point) {
  let m = materials[objects[in.id].material];
  let color = textureSample(colorMap, tiled, in.uv * m.uv.xy + m.uv.zw) * m.color * in.color;
  let a = color.a;
  if (m.transmit > 0.0 && m.mode != 1u) {
    if (heldBack(m, in, color) <= noiseAt(in.position.xy, frame.jitter.z)) { discard; }
  } else if (m.cloth.w > 0.0) {
    if (1.0 - a * (1.0 - m.cloth.w) > noiseAt(in.position.xy, frame.jitter.z)) { discard; }
  } else if (a < m.cutoff) { discard; }
}
