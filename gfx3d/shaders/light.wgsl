// Lights, shadows and surfaces. Group 2 holds what earlier passes made.
struct Light {
  position: vec3f, reach: f32,
  color: vec3f, kind: f32,
  direction: vec3f, cosOuter: f32,
  right: vec3f, cosScale: f32,
  size: f32, layer: f32, width: f32, height: f32,
}
@group(2) @binding(0) var sunMap: texture_depth_2d_array;
@group(2) @binding(1) var lampMap: texture_depth_2d_array;
@group(2) @binding(2) var compare: sampler_comparison;
@group(2) @binding(3) var smooth_: sampler;
@group(2) @binding(4) var glossyCube: texture_cube<f32>;
@group(2) @binding(5) var diffuseCube: texture_cube<f32>;
@group(2) @binding(6) var<storage, read> lights: array<Light>;
@group(2) @binding(7) var<storage, read> clusters: array<u32>;
@group(2) @binding(8) var<storage, read> lampViews: array<mat4x4f>;
@group(2) @binding(9) var depthMap: texture_depth_2d;
@group(2) @binding(10) var bounceMap: texture_2d<f32>;
@group(2) @binding(11) var mirrorMap: texture_2d<f32>;
@group(2) @binding(12) var behindMap: texture_2d<f32>;
@group(2) @binding(13) var facingMap: texture_2d<f32>;
struct FieldPoint { needed: u32, looks: u32, cell: u32, place: u32, mean: f32, moves: u32, known: u32, wanted: u32, air: vec4f }
@group(2) @binding(14) var<uniform> field: Field;
@group(2) @binding(15) var<storage, read> fieldPoints: array<FieldPoint>;
@group(2) @binding(17) var fieldSoft: texture_2d<f32>;
@group(2) @binding(16) var fieldSight: texture_2d<f32>;
@group(2) @binding(18) var thinMap: texture_2d_array<u32>;

fn fieldStrange(level: u32, slot: vec3u, cell: vec3i) -> bool {
  let i = pointIndex(level, slot);
  return fieldPoints[i].cell != cellMark(level, cell) || fieldPoints[i].known == 0u;
}
// The light of the surroundings: the sky, or what the light field knows where there is one.
// `open` is the share of the sky that is seen in front of the surface, and `rest` the light that is not from the sky.
struct Around { soft: vec3f, back: vec3f, glossy: vec3f, sure: f32, rest: vec3f, open: f32 }
fn aroundAt(world: vec3f, flat_: vec3f, v: vec3f, n: vec3f, r: vec3f, rough: f32, both: bool) -> Around {
  var out = Around(textureSampleLevel(diffuseCube, smooth_, n, 0.0).rgb, textureSampleLevel(diffuseCube, smooth_, -n, 0.0).rgb,
    textureSampleLevel(glossyCube, smooth_, r, rough * 6.0).rgb, 0.0, vec3f(0.0), 1.0);
  if (field.knobs.x <= 0.0) { return out; }
  let near = fieldAt(world, flat_, v * distance(world, frame.eye.xyz), n, r, true);
  out.sure = near.sure * field.knobs.x;
  // Points know no sharp images. Where they see the sky, the sky's own image is better.
  let sky = textureSampleLevel(diffuseCube, smooth_, r, 0.0).rgb;
  let part = select(vec3f(0.0), near.along / max(near.sure, 1e-3), near.sure > 0.0);
  let open = select(0.0, near.alongSky / max(near.sure, 1e-3), near.sure > 0.0);
  out.open = mix(1.0, near.softSky / max(near.sure, 1e-3), out.sure);
  let all_ = mix(out.soft, near.soft / max(near.sure, 1e-3), out.sure);
  out.rest = max(all_ - out.soft * out.open, vec3f(0.0));
  out.soft = all_;
  out.glossy = mix(out.glossy, out.glossy * open + max(part - sky * open, vec3f(0.0)), out.sure);
  if (both) {
    let other = fieldAt(world, -flat_, -flat_, -n, -n, false);
    out.back = mix(out.back, other.soft / max(other.sure, 1e-3), other.sure * field.knobs.x);
  }
  return out;
}

fn viewDepth(world: vec3f) -> f32 { return -(frame.view * vec4f(world, 1.0)).z; }

fn sunShadow(world: vec3f, normal: vec3f, depth: f32, pixel: vec2f) -> f32 {
  if (frame.sunColor.w < 0.5) { return 1.0; }
  let nl = dot(normal, frame.sunDir.xyz);
  var c = 0;
  while (c < 4 && depth > frame.splits[c]) { c++; }
  if (c > 3) { return 1.0; }
  // Blends cascades with noise instead of a visible seam.
  let noise = noiseAt(pixel, frame.jitter.z);
  let edge = depth / frame.splits[c];
  if (c < 3 && edge > 0.85 && (edge - 0.85) / 0.15 > noise) { c++; }
  let texel = frame.texels[c];
  let offset = normal * texel * (1.2 + 2.0 * saturate1(1.0 - nl)) + frame.sunDir.xyz * texel * 0.5;
  let p = (frame.cascades[c] * vec4f(world + offset, 1.0)).xyz;
  let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || p.z <= 0.0) { return 1.0; }
  let size = vec2f(textureDimensions(sunMap));
  // The depth range of a cascade in metres sits in the third row.
  let range = 1.0 / length(vec3f(frame.cascades[c][0].z, frame.cascades[c][1].z, frame.cascades[c][2].z));
  let search = clamp(frame.sunDir.w * 12.0 / texel, 2.0, 24.0) / size.x;
  var found = 0.0;
  var sum = 0.0;
  for (var i = 0; i < 10; i++) {
    let q = uv + vogel(f32(i), 10.0, noise) * search;
    let d = textureLoad(sunMap, vec2i(q * size), c, 0);
    if (d > p.z) { sum += d; found += 1.0; }
  }
  if (found < 0.5) { return 1.0; }
  let gap = (sum / found - p.z) * range;
  let blur = clamp(gap * frame.sunDir.w / texel, 2.0, 40.0) / size.x;
  // Something in the way of every ray, in a wider circle than the soft edge needs.
  if (found > 9.5 && blur <= search && c < 3) { return 0.0; }
  var lit = 0.0;
  for (var i = 0; i < 16; i++) {
    lit += textureSampleCompareLevel(sunMap, compare, uv + vogel(f32(i), 16.0, noise) * blur, c, p.z);
  }
  let fade = saturate1((depth / frame.splits.w - 0.9) * 10.0);
  return mix(lit / 16.0, 1.0, fade);
}

// Small shadows where things touch, found on screen.
fn contactShadow(world: vec3f, dir: vec3f, reach: f32, pixel: vec2f) -> f32 {
  let noise = noiseAt(pixel + 17.0, frame.jitter.z);
  let a = frame.viewProj * vec4f(world, 1.0);
  let b = frame.viewProj * vec4f(world + dir * reach, 1.0);
  for (var i = 0; i < 8; i++) {
    let t = (f32(i) + 0.3 + noise * 0.7) / 8.0;
    let c = mix(a, b, t * t);
    let p = c.xyz / c.w;
    let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
    let d = textureLoad(depthMap, vec2i(uv * frame.size.xy), 0);
    if (d <= 0.0) { continue; }
    let front = metres(d);
    let here = metres(p.z);
    let gap = here - front;
    if (gap > here * 0.0015 + 0.002 && gap < reach * 0.6) { return t; }
  }
  return 1.0;
}

// Where a point is in the shadow map of a lamp: xy, depth and layer. The layer is -1 behind the lamp.
fn lampSpot(l: Light, world: vec3f, moved: vec3f) -> vec4f {
  var layer = i32(l.layer);
  if (l.kind < 1.5) {
    let v = world - l.position;
    let a = abs(v);
    if (a.x >= a.y && a.x >= a.z) { layer += select(1, 0, v.x > 0.0); }
    else if (a.y >= a.z) { layer += select(3, 2, v.y > 0.0); }
    else { layer += select(5, 4, v.z > 0.0); }
  }
  let c = lampViews[layer] * vec4f(moved, 1.0);
  if (c.w <= 0.0) { return vec4f(-1.0); }
  let p = c.xyz / c.w;
  return vec4f(p.xy * vec2f(0.5, -0.5) + 0.5, p.z, f32(layer));
}
fn lampShadow(l: Light, world: vec3f, normal: vec3f, toLight: vec3f, pixel: vec2f) -> f32 {
  if (l.layer < 0.0) { return 1.0; }
  let dist = distance(world, l.position);
  // Panels see twice as much with the same map.
  let texel = dist * select(2.0, 3.5, l.kind > 2.5) / f32(textureDimensions(lampMap).x);
  let p = lampSpot(l, world, world + normal * texel * 2.5 + toLight * min(0.01, texel * 3.0));
  if (p.w < 0.0) { return 1.0; }
  let uv = p.xy;
  let layer = i32(p.w);
  let noise = noiseAt(pixel + 31.0, frame.jitter.z);
  let size = f32(textureDimensions(lampMap).x);
  var found = 0.0;
  var sum = 0.0;
  let search = clamp(l.size / dist, 0.002, select(0.04, 0.1, l.kind > 2.5));
  for (var i = 0; i < 6; i++) {
    let q = clamp(uv + vogel(f32(i), 6.0, noise) * search, vec2f(0.0), vec2f(0.999));
    let d = textureLoad(lampMap, vec2i(q * size), layer, 0);
    if (d > p.z) { sum += 1.0 / d; found += 1.0; }
  }
  if (found < 0.5) { return 1.0; }
  let ratio = max(sum / found, 1e-4) * p.z;
  let blur = clamp((1.0 / max(ratio, 0.05) - 1.0) * l.size / dist * 0.6, 1.2 / size, select(0.05, 0.1, l.kind > 2.5));
  if (found > 5.5 && blur <= search) { return 0.0; }
  var lit = 0.0;
  for (var i = 0; i < 10; i++) {
    lit += textureSampleCompareLevel(lampMap, compare, clamp(uv + vogel(f32(i), 10.0, noise) * blur, vec2f(0.0), vec2f(1.0)), layer, p.z);
  }
  return lit / 10.0;
}

struct Shade {
  n: vec3f, v: vec3f, r: vec3f, nv: f32,
  diffuse: vec3f, f0: vec3f, f90: f32, a: f32,
  ax: f32, ay: f32, x: vec3f, y: vec3f,
  coatN: vec3f, coatA: f32, coat: f32,
  sheen: vec4f, scatter: vec4f, energy: vec3f,
}
fn ggx(nh: f32, a: f32) -> f32 { let d = (nh * a - nh) * nh + 1.0; return a / (PI * d * d) * a; }
fn smith(nv: f32, nl: f32, a: f32) -> f32 {
  let k = a * a;
  return 0.5 / max(nl * sqrt(nv * nv * (1.0 - k) + k) + nv * sqrt(nl * nl * (1.0 - k) + k), 1e-5);
}
fn schlick(f0: vec3f, f90: f32, c: f32) -> vec3f { let p = pow(1.0 - c, 5.0); return f0 * (1.0 - p) + f90 * p; }

// Light of strength 1 that arrives straight on turns a white surface white,
// so mirrors get the factor of pi that diffuse surfaces lose.
// The two halves are apart, because lamps with a size shine into mirrors from another direction.
fn shadeSoft(s: Shade, l: vec3f, color: vec3f, lit: f32) -> vec3f {
  let raw = dot(s.n, l);
  let nl = saturate1(raw);
  if (s.scatter.w <= 0.0) { return s.diffuse * color * nl * lit; }
  // Light wraps around and bleeds through.
  let w = s.scatter.w * 0.6;
  let soft = saturate1((raw + w) / ((1.0 + w) * (1.0 + w)));
  let back = pow(saturate1(dot(s.v, -normalize(l + s.n * 0.35))), 4.0) * s.scatter.w;
  return s.diffuse * color * mix(vec3f(nl * lit), soft * s.scatter.rgb * mix(lit, 1.0, 0.25) + nl * lit * (1.0 - s.scatter.rgb * 0.4), s.scatter.w)
    + color * s.scatter.rgb * back * mix(lit, 1.0, 0.3) * 0.6;
}
fn shadeGloss(s: Shade, l: vec3f, color: vec3f, lit: f32, a: f32, energy: f32) -> vec3f {
  let nl = saturate1(dot(s.n, l));
  if (nl <= 0.0 || lit <= 0.0) { return vec3f(0.0); }
  let h = normalize(s.v + l);
  let nh = saturate1(dot(s.n, h));
  let vh = saturate1(dot(s.v, h));
  var d = ggx(nh, a);
  if (s.ax != s.ay) {
    let q = vec3f(dot(s.x, h) / s.ax, dot(s.y, h) / s.ay, nh);
    let e = dot(q, q);
    d = 1.0 / (PI * s.ax * s.ay * e * e);
  }
  var spec = schlick(s.f0, s.f90, vh) * min(d * smith(s.nv, nl, a), 4000.0) * s.energy * energy;
  if (s.sheen.w > 0.0) {
    let inv = 1.0 / max(s.sheen.w * s.sheen.w, 0.01);
    let sinH = sqrt(max(1.0 - nh * nh, 0.0078));
    let charlie = (2.0 + inv) * pow(sinH, inv) / (2.0 * PI);
    spec += s.sheen.rgb * charlie / (4.0 * (nl + s.nv - nl * s.nv));
  }
  var out = PI * spec * color * nl * lit;
  if (s.coat > 0.0) {
    let cn = saturate1(dot(s.coatN, l));
    let cf = (0.04 + 0.96 * pow(1.0 - vh, 5.0)) * s.coat;
    let ch = saturate1(dot(s.coatN, h));
    out = out * (1.0 - cf) + PI * cf * min(ggx(ch, s.coatA) * smith(saturate1(dot(s.coatN, s.v)) + 1e-4, cn, s.coatA), 4000.0) * color * cn * lit;
  }
  return out;
}

fn edgeLight(a: vec3f, b: vec3f) -> vec3f {
  let c = clamp(dot(a, b), -0.9999, 0.9999);
  return cross(a, b) * (acos(c) / sqrt(1.0 - c * c));
}
fn shadeLamp(s: Shade, l: Light, world: vec3f, smoothN: vec3f, receives: bool, pixel: vec2f) -> vec3f {
  let to = l.position - world;
  let dist = length(to);
  if (dist > l.reach) { return vec3f(0.0); }
  let window = saturate1(1.0 - pow(dist / l.reach, 4.0));
  if (l.kind > 2.5) {
    let up = cross(l.right, l.direction);
    let ex = l.right * l.width * 0.5;
    let ey = up * l.height * 0.5;
    if (dot(-to, l.direction) <= 0.0) { return vec3f(0.0); }
    let p0 = normalize(to - ex - ey); let p1 = normalize(to + ex - ey);
    let p2 = normalize(to + ex + ey); let p3 = normalize(to - ex + ey);
    let flow = edgeLight(p0, p1) + edgeLight(p1, p2) + edgeLight(p2, p3) + edgeLight(p3, p0);
    let size = length(flow);
    let c = abs(dot(flow, s.n)) / max(size, 1e-5) * sign(dot(to, s.n));
    // The cosine of a sphere that covers as much of the view, cut by the horizon.
    let k = saturate1(size / (2.0 * PI));
    let form = k * max((k * k + c) / (k + 1.0), 0.0);
    var out = s.diffuse * l.color * form;
    let t = dot(to, l.direction) / min(dot(s.r, l.direction), -1e-3);
    let hit = s.r * max(t, 0.0) - to;
    let q = vec2f(clamp(dot(hit, l.right), -l.width * 0.5, l.width * 0.5), clamp(dot(hit, up), -l.height * 0.5, l.height * 0.5));
    let near = to + l.right * q.x + up * q.y;
    let nd = length(near);
    let wide = saturate1(s.a + sqrt(l.width * l.height) * 0.3 / nd);
    out += shadeGloss(s, near / nd, l.color * l.width * l.height / (PI * nd * nd + l.width * l.height * 0.1), saturate1(dot(-near / nd, l.direction)), s.a, (s.a / wide) * (s.a / wide));
    if (receives) { out *= lampShadow(l, world, smoothN, to / dist, pixel); }
    return out * window * window;
  }
  let dir = to / dist;
  var power = window * window / max(dist * dist, 0.0001);
  if (l.kind > 1.5) {
    let c = saturate1((dot(-dir, l.direction) - l.cosOuter) * l.cosScale);
    power *= c * c * (3.0 - 2.0 * c);
  }
  if (power <= 0.0) { return vec3f(0.0); }
  var lit = 1.0;
  if (receives) { lit = lampShadow(l, world, smoothN, dir, pixel); }
  // A round bulb: aim at the point of it nearest to the mirror ray.
  let across = dot(to, s.r) * s.r - to;
  let near = normalize(to + across * saturate1(l.size / max(length(across), 1e-4)));
  let wide = saturate1(s.a + l.size * 0.5 / dist);
  return shadeSoft(s, dir, l.color * power, lit) + shadeGloss(s, near, l.color * power, lit, s.a, (s.a / wide) * (s.a / wide));
}
fn clusterOf(pixel: vec2f, depth: f32) -> u32 {
  let slice = clamp(i32(log2(max(depth, 1e-4)) * frame.clusters.x + frame.clusters.y), 0, 23);
  let cell = vec2i(clamp(pixel * frame.size.zw, vec2f(0.0), vec2f(0.9999)) * vec2f(16.0, 9.0));
  return u32(cell.x + cell.y * 16 + slice * 144);
}

// Rough mirrors scatter their rays, so neighbours share what they found.
// Bright finds count for less, which stops single pixels from sparkling.
fn mirrorAt(at: vec2i, rough: f32) -> vec4f {
  // The search for mirror images leaves rough surfaces out.
  if (rough > 0.65 || frame.effects.y <= 0.0) { return vec4f(0.0); }
  let mine = textureLoad(mirrorMap, at, 0);
  if (rough < 0.04) { return mine; }
  let far = metres(textureLoad(depthMap, at, 0));
  let last = vec2i(frame.size.xy) - 1;
  let wide = 1.0 + 5.0 * smoothstep(0.04, 0.3, rough);
  var sum = vec3f(0.0);
  var found = 0.0;
  var total = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      for (var ring = 1; ring <= 2; ring++) {
        let q = clamp(at + vec2i(round(vec2f(f32(x), f32(y)) * wide * f32(ring) * 0.5)), vec2i(0), last);
        let there = textureLoad(mirrorMap, q, 0);
        var w = exp(-abs(metres(textureLoad(depthMap, q, 0)) - far) / (far * 0.01));
        total += w;
        found += there.a * w;
        w *= there.a / (1.0 + luma(there.rgb));
        sum += there.rgb * w;
      }
    }
  }
  if (found <= 0.0) { return vec4f(0.0); }
  // The weights without the brightness term give the average back.
  let tamed = sum / found;
  return vec4f(tamed / max(1.0 - luma(tamed), 0.05), found / total);
}

// How much of a mirror's light comes back, for the light of the surroundings.
fn mirrorShare(rough: f32, nv: f32) -> vec2f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
  let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1;
  let a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2f(-1.04, 1.04) * a + r.zw;
}
fn film(cosine: f32, nm: f32, f0: vec3f) -> vec3f {
  let inside = sqrt(1.0 - (1.0 - cosine * cosine) / (1.3 * 1.3));
  let phase = 4.0 * PI * 1.3 * nm * inside / vec3f(650.0, 532.0, 450.0);
  return clamp(f0 + (vec3f(0.5) + 0.5 * cos(phase)) * 0.75, vec3f(0.0), vec3f(1.0));
}

fn fogAmount(world: vec3f, most: f32) -> f32 {
  let density = frame.fogColor.w;
  if (density <= 0.0) { return 0.0; }
  let ray = world - frame.eye.xyz;
  let dist = max(min(length(ray), most) - frame.wind.w, 0.0);
  let rise = ray.y / max(length(ray), 1e-4);
  let k = frame.fog.x;
  var depth = density * dist;
  if (k > 0.0) {
    let x = k * rise * dist;
    let along = select((1.0 - exp(-x)) / x, 1.0 - x * 0.5, abs(x) < 1e-3);
    depth = density * exp(-k * max(frame.eye.y, -20.0)) * dist * along;
  }
  return 1.0 - exp(-min(depth, 40.0));
}
fn fogLight(dir: vec3f) -> vec3f {
  let g = frame.fog.z;
  let mu = dot(dir, frame.sunDir.xyz);
  let glow = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.25;
  let flat_ = normalize(vec3f(dir.x, max(dir.y, 0.0) * 0.5 + 0.08, dir.z));
  let air = textureSampleLevel(glossyCube, smooth_, flat_, 4.0).rgb * 0.8 + textureSampleLevel(diffuseCube, smooth_, vec3f(0, 1, 0), 0.0).rgb * 0.2;
  if (frame.skyKey.w > 0.5 && frame.skyKey.w < 2.5) { return frame.fogColor.rgb * frame.skyHorizon.rgb * frame.skyGround.w + select(frame.fogColor.rgb * frame.sunColor.rgb * glow, vec3f(0.0), frame.fog.y > 0.0 || frame.skyKey.w > 1.5); }
  return frame.fogColor.rgb * (air + select(frame.sunColor.rgb * glow, vec3f(0.0), frame.fog.y > 0.0));
}

fn litSurface(s: Surface, m: Material, pixel: vec2f, receives: bool, solid: bool) -> vec4f {
  if ((m.bits & 32u) != 0u) { return vec4f(s.color + s.glow, s.alpha); }
  var v = normalize(frame.eye.xyz - s.world);
  if (frame.clusters.w > 0.5) { v = vec3f(frame.view[0].z, frame.view[1].z, frame.view[2].z); }
  if (m.cloth.x > 0.0) { return litCloth(s, m, v, pixel, receives, solid); }
  let depth = viewDepth(s.world);
  var k: Shade;
  k.n = s.normal;
  k.v = v;
  k.nv = max(dot(s.normal, v), 1e-4);
  k.r = reflect(-v, s.normal);
  k.a = max(s.rough * s.rough, 0.0009);
  let base = pow((m.ior - 1.0) / (m.ior + 1.0), 2.0);
  k.f0 = mix(vec3f(base), s.color, s.metal);
  if (m.film > 0.0) { k.f0 = mix(k.f0, film(k.nv, m.filmThickness, k.f0), m.film); }
  k.f90 = saturate1(50.0 * max(k.f0.r, max(k.f0.g, k.f0.b)));
  k.diffuse = s.color * (1.0 - s.metal) * (1.0 - s.transmit) * (1.0 - max(k.f0.r, max(k.f0.g, k.f0.b)) * (1.0 - s.metal));
  // What comes through from the other side: only soft light, so everything else stays empty.
  var through: Shade;
  if (m.thin > 0.0) {
    through.n = -s.normal; through.v = v; through.r = -s.normal; through.nv = 1.0; through.a = 1.0; through.ax = 1.0; through.ay = 1.0;
    through.x = s.tangent; through.y = s.tangent; through.coatN = -s.smoothNormal; through.coatA = 1.0; through.energy = vec3f(1.0);
    through.diffuse = k.diffuse * m.thin;
    k.diffuse *= 1.0 - m.thin;
  }
  k.ax = k.a; k.ay = k.a;
  if (m.brushed != 0.0) {
    let t = s.tangent * cos(m.brushedTurn) + cross(s.normal, s.tangent) * sin(m.brushedTurn);
    k.x = t;
    k.y = cross(s.normal, t);
    k.ax = max(k.a * (1.0 + m.brushed), 0.001);
    k.ay = max(k.a * (1.0 - m.brushed), 0.001);
    // Bends the mirror ray the way stretched highlights do.
    let across = select(k.x, k.y, m.brushed > 0.0);
    k.r = reflect(-v, normalize(mix(s.normal, normalize(cross(cross(across, v), across)), abs(m.brushed) * 0.6)));
  }
  k.coat = s.coat;
  k.coatN = s.smoothNormal;
  k.coatA = max(m.coatRough * m.coatRough, 0.0009);
  k.sheen = select(vec4f(0.0), m.sheen, any(m.sheen.rgb > vec3f(0.0)));
  k.scatter = m.scatter;
  let share = mirrorShare(s.rough, k.nv);
  k.energy = 1.0 + k.f0 * (1.0 / max(share.x + share.y, 0.05) - 1.0);

  var light = vec3f(0.0);
  if (luma(frame.sunColor.rgb) > 0.0) {
    var lit = 1.0;
    var sun = frame.sunColor.rgb;
    if (receives) {
      if (dot(s.smoothNormal, frame.sunDir.xyz) > -0.2 || m.scatter.w > 0.0) {
        lit = sunShadow(s.world, s.smoothNormal, depth, pixel);
        let through = sunThrough(s.world, s.smoothNormal, depth, pixel, lit, m.thin > 0.0);
        sun *= through.light;
        // On screen, cloth hides the sun altogether. Behind it, the shadow map has to do.
        if (solid && lit > 0.0) { lit *= max(contactShadow(s.world + s.smoothNormal * depth * 0.001, frame.sunDir.xyz, min(0.02 * depth + 0.03, 0.4), pixel), 1.0 - through.open); }
      } else { lit = 0.0; }
    }
    // The sun is a small disc, so smooth surfaces show it round.
    let off = k.r - frame.sunDir.xyz * dot(k.r, frame.sunDir.xyz);
    let disc = normalize(frame.sunDir.xyz + off * saturate1(sin(frame.sunDir.w) / max(length(off), 1e-4)));
    let wide = saturate1(k.a + frame.sunDir.w * 0.5);
    light += shadeSoft(k, frame.sunDir.xyz, sun, lit);
    light += shadeGloss(k, disc, sun, lit, k.a, (k.a / wide) * (k.a / wide));
    if (m.thin > 0.0 && dot(through.n, frame.sunDir.xyz) > 0.0) {
      var behind = 1.0;
      var other = frame.sunColor.rgb;
      if (receives) {
        behind = sunShadow(s.world, -s.smoothNormal, depth, pixel);
        other *= sunThrough(s.world, -s.smoothNormal, depth, pixel, behind, true).light;
      }
      light += shadeSoft(through, frame.sunDir.xyz, other, behind);
    }
  }
  if (frame.clusters.z > 0.0) {
    let c = clusterOf(pixel, depth);
    let start0 = clusters[c * 2u];
    let count = clusters[c * 2u + 1u];
    for (var i = 0u; i < count; i++) { light += shadeLamp(k, lights[clusters[start0 + i]], s.world, s.smoothNormal, receives, pixel); }
    if (m.thin > 0.0) {
      for (var i = 0u; i < count; i++) { light += shadeLamp(through, lights[clusters[start0 + i]], s.world, -s.smoothNormal, receives, pixel); }
    }
  }

  // Light of the surroundings.
  var open = s.occlusion;
  var bounce = vec3f(0.0);
  var mirror = vec4f(0.0);
  if (solid) {
    let g = textureLoad(bounceMap, vec2i(pixel), 0);
    open = min(open, mix(1.0, g.a, frame.effects.x));
    bounce = g.rgb * frame.effects.z;
    mirror = mirrorAt(vec2i(pixel), s.rough) * vec4f(1.0, 1.0, 1.0, frame.effects.y);
  }
  let near = aroundAt(s.world, s.smoothNormal, v, s.normal, k.r, s.rough, m.thin > 0.0 || m.scatter.w > 0.0);
  var around = near.soft;
  // Bright surfaces light their own corners.
  var many = max(vec3f(open), ((open * (2.0404 * s.color - 0.3324) + (-4.7951 * s.color + 0.6417)) * open + (2.7552 * s.color + 0.6903)) * open);
  // With the light field, what bounces close by is all that is missing.
  many = mix(many, vec3f(open), near.sure * saturate1(frame.effects.z));
  if (solid && field.knobs.y > 0.5) {
    // This pixel looked around by itself, and what it saw is all there is.
    around = mix(around, textureLoad(bounceMap, vec2i(pixel), 0).rgb, field.knobs.x);
    many = mix(many, vec3f(s.occlusion), field.knobs.x);
    bounce = vec3f(0.0);
  }
  light += k.diffuse * (around * many + bounce);
  if (m.thin > 0.0) { light += through.diffuse * near.back * open; }
  if (m.scatter.w > 0.0) { light += k.diffuse * m.scatter.rgb * m.scatter.w * 0.35 * near.back * open; }
  var glossy = near.glossy;
  // Rays that would go into the surface see less.
  let under = saturate1(1.0 + dot(k.r, s.smoothNormal));
  let shut = saturate1(pow(k.nv + open, exp2(-16.0 * s.rough - 1.0)) - 1.0 + open);
  glossy *= shut * under * under;
  glossy = mix(glossy, mirror.rgb, mirror.a);
  let mirrored = k.f0 * share.x + k.f90 * share.y;
  light += glossy * mirrored * k.energy;
  if (k.sheen.w > 0.0) { light += k.sheen.rgb * around * open * pow(1.0 - k.nv, 3.0) * (1.0 - 0.5 * k.sheen.w); }
  if (s.transmit > 0.0) {
    // Looks through the surface at what is behind it, bent and blurred.
    let bent = refract(-v, s.normal, 1.0 / m.ior);
    // Solid things bend light once more on the way out, by about as much.
    var out = normalize(mix(bent, bent * 2.0 + v, saturate1(m.thick * 2.0)));
    var exit = s.world + bent * m.thick + out * m.thick * 2.0;
    var path = m.thick;
    if (m.slab > 0.0) {
      path = slabDistance(m.thick, m.ior, saturate1(dot(s.normal, v)));
      exit = s.world + bent * path;
      out = -v;
    }
    let c = frame.viewProj * vec4f(exit, 1.0);
    let uv = c.xy / c.w * vec2f(0.5, -0.5) + 0.5;
    let off = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
    let lod = log2(frame.size.x) * saturate1(s.rough * (m.ior * 2.0 - 2.0)) * 0.75;
    var behind = textureSampleLevel(behindMap, smooth_, clamp(uv, vec2f(0.002), vec2f(0.998)), lod).rgb;
    let beyond = textureSampleLevel(glossyCube, smooth_, out, s.rough * 6.0).rgb;
    behind = mix(behind, beyond, select(smoothstep(0.42, 0.52, off), 1.0, c.w <= 0.0));
    if (m.slab > 0.0) { behind *= slabTransmission(m.absorb, path); }
    else if (m.absorb.w > 0.0) { behind *= pow(max(m.absorb.rgb, vec3f(1e-4)), vec3f(m.thick / m.absorb.w)); }
    light += behind * s.color * s.transmit * (1.0 - s.metal) * (1.0 - mirrored);
  }
  if (k.coat > 0.0) {
    let cv = saturate1(dot(k.coatN, v));
    let cf = (0.04 + 0.96 * pow(1.0 - cv, 5.0)) * k.coat;
    let r = reflect(-v, k.coatN);
    light = light * (1.0 - cf) + aroundAt(s.world, s.smoothNormal, v, s.smoothNormal, r, m.coatRough, false).glossy * cf * open;
  }
  return vec4f(light + s.glow, s.alpha);
}
fn litColor(in: Point, front: bool, solid: bool) -> vec4f {
  let o = objects[in.id];
  let m = materials[o.material];
  let s = surfaceAt(in, front);
  if (missing(m, s, in.position.xy)) { discard; }
  return litSurface(s, m, in.position.xy, (o.flags & 4u) != 0u, solid);
}

@fragment fn solidMain(in: Point, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  return vec4f(min(litColor(in, front, true).rgb, vec3f(2000.0)), 1.0);
}
// Colour is premultiplied. Alpha 0 with colour adds light.
@fragment fn clearMain(in: Point, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let m = materials[objects[in.id].material];
  var c = litColor(in, front, false);
  let ray = in.world - frame.eye.xyz;
  let fog = fogAmount(in.world, 1e6);
  if (m.mode == 3u) { return vec4f(c.rgb * c.a * (1.0 - fog), 0.0); }
  var a = c.a;
  if ((m.bits & 128u) != 0u || m.transmit > 0.0) { a = 1.0; }
  // What is behind glass already has its fog.
  let own = select(fog, fog * 0.0, m.transmit > 0.0);
  let air = airLight(normalize(ray), length(ray), own, noiseAt(in.position.xy + 23.0, frame.jitter.z), 4);
  return vec4f(mix(c.rgb, air, own) * a, a);
}

// Decals: the far sides of a box. The surface comes from the depth behind them.
@vertex fn decalVertex(in: Corner, @builtin(instance_index) instance: u32) -> Point {
  let id = ids[instance];
  let o = objects[id];
  var out: Point;
  out.world = place(o.now0, o.now1, o.now2, in.position);
  out.position = eyeView.viewProj * vec4f(out.world, 1.0);
  // The size of the box.
  out.tangent = vec4f(abs(in.position) * 2.0, 1.0);
  out.color = unpack4x8unorm(o.tint);
  out.id = id;
  return out;
}
fn behindAt(at: vec2i) -> vec3f {
  let uv = (vec2f(at) + 0.5) * frame.size.zw;
  let q = frame.invViewProj * vec4f(uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), max(textureLoad(depthMap, at, 0), 1e-7), 1.0);
  return q.xyz / q.w;
}
// The way to the neighbour that is on the same surface.
fn stepTo(at: vec2i, side: vec2i, here: vec3f) -> vec3f {
  let a = behindAt(at + side) - here;
  let b = here - behindAt(at - side);
  return select(b, a, dot(a, a) < dot(b, b));
}
@fragment fn decalMain(in: Point) -> @location(0) vec4f {
  let o = objects[in.id];
  let m = materials[o.material];
  let at = vec2i(in.position.xy);
  let here = behindAt(at);
  let away = here - vec3f(o.now0.w, o.now1.w, o.now2.w);
  let x = vec3f(o.now0.x, o.now1.x, o.now2.x);
  let y = vec3f(o.now0.y, o.now1.y, o.now2.y);
  let z = vec3f(o.now0.z, o.now1.z, o.now2.z);
  let toBox = array<vec3f, 3>(x / (dot(x, x) * in.tangent.x), y / (dot(y, y) * in.tangent.y), z / (dot(z, z) * in.tangent.z));
  let p = vec3f(dot(away, toBox[0]), dot(away, toBox[1]), dot(away, toBox[2]));
  let n = normalize(textureLoad(facingMap, at, 0).xyz);
  // Not on the sides of things.
  let facing = smoothstep(0.15, 0.45, dot(n, normalize(y)));
  if (textureLoad(depthMap, at, 0) <= 0.0 || any(abs(p) > vec3f(0.5)) || facing <= 0.0) { discard; }
  let across = stepTo(at, vec2i(1, 0), here);
  let down = stepTo(at, vec2i(0, 1), here);
  let dx = vec2f(dot(across, toBox[0]), dot(across, toBox[2])) * m.uv.xy;
  let dy = vec2f(dot(down, toBox[0]), dot(down, toBox[2])) * m.uv.xy;
  let t = sampleAll(m, (p.xz + 0.5) * m.uv.xy + m.uv.zw, dx, dy);
  var s: Surface;
  s.world = here;
  s.smoothNormal = n;
  s.tangent = normalize(x - n * dot(x, n));
  s.normal = normalize(s.tangent * t.normal.x - cross(n, s.tangent) * t.normal.y + n * max(t.normal.z, 0.05));
  s.color = m.color.rgb * in.color.rgb * t.color.rgb;
  s.alpha = m.color.a * t.color.a;
  s.metal = saturate1(m.metal * t.orm.b);
  s.rough = clamp(m.rough * t.orm.g, 0.03, 1.0);
  s.occlusion = t.orm.r;
  s.glow = m.glow * t.glow;
  s.coat = m.coat;
  //CUSTOM custom(&s, m.custom);
  s.alpha *= facing * saturate1((0.5 - abs(p.y)) * 8.0);
  if (s.alpha <= 0.002) { discard; }
  let c = litSurface(s, m, in.position.xy, (o.flags & 4u) != 0u, true);
  let lit = min(c.rgb, vec3f(2000.0));
  if (m.mode == 3u) { return vec4f(lit * c.a * (1.0 - fogAmount(here, 1e6)), 0.0); }
  let ray = here - frame.eye.xyz;
  let fog = fogAmount(here, 1e6);
  return vec4f(mix(lit, airLight(normalize(ray), length(ray), fog, noiseAt(in.position.xy + 23.0, frame.jitter.z), 4), fog) * c.a, c.a);
}
