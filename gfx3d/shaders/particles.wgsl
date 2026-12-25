// Small things that face the camera. particles.silk has the same path as placeOf().
struct Light {
  position: vec3f, reach: f32,
  color: vec3f, kind: f32,
  direction: vec3f, cosOuter: f32,
  right: vec3f, cosScale: f32,
  size: f32, layer: f32, width: f32, height: f32,
}
struct Birth { place: vec3f, born: f32, push: vec3f, bits: u32 }
struct Recipe {
  start: vec4f, middle: vec4f, end: vec4f,
  sizes: vec4f,   // start, middle, end, how much they differ
  gravity: vec4f, // w: drag
  swirl: vec4f,   // metres, per metre, speed, share of the wind
  look: vec4f,    // speck, additive, lit, soft
  turn: vec4f,    // spin, stretch, where the middle is, twinkle
  sheet: vec4f,   // columns, rows, 1 with a texture, 1 when flat
  life: vec4f,    // shortest, longest, seconds now, scale
  ground: vec4f,  // height, 1 when it lands
  row0: vec4f, row1: vec4f, row2: vec4f,
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> births: array<Birth>;
@group(0) @binding(2) var<storage, read> recipes: array<Recipe>;
@group(0) @binding(3) var<storage, read> lights: array<Light>;
@group(0) @binding(4) var<storage, read> clusters: array<u32>;
@group(0) @binding(5) var sunMap: texture_depth_2d_array;
@group(0) @binding(6) var compare: sampler_comparison;
@group(0) @binding(7) var diffuseCube: texture_cube<f32>;
@group(0) @binding(8) var smooth_: sampler;
@group(0) @binding(9) var depthMap: texture_depth_2d;
struct FieldPoint { needed: u32, looks: u32, cell: u32, place: u32, mean: f32, moves: u32, known: u32, wanted: u32, air: vec4f }
@group(0) @binding(10) var<uniform> field: Field;
@group(0) @binding(11) var<storage, read> fieldPoints: array<FieldPoint>;
@group(0) @binding(12) var fieldSight: texture_2d<f32>;
@group(0) @binding(13) var thinMap: texture_2d_array<u32>;
@group(1) @binding(0) var picture: texture_2d<f32>;

struct Mote {
  @builtin(position) position: vec4f,
  @location(0) at: vec2f,
  @location(1) light: vec3f,
  // Age from 0 to 1, a number of its own, how visible it is, metres in front of the camera.
  @location(2) state: vec4f,
  @location(3) world: vec3f,
  @location(4) @interpolate(flat) recipe: u32,
  // Bounced light around it, and how much of the sky it sees.
  @location(5) @interpolate(flat) around: vec4f,
}

fn pathAt(r: Recipe, b: Birth, age: f32, now: f32) -> vec3f {
  var p = b.place + b.push * age + r.gravity.xyz * age * age * 0.5;
  let drag = r.gravity.w;
  if (drag > 0.001) {
    let end = frame.wind.xyz * r.swirl.w + r.gravity.xyz / drag;
    p = b.place + end * age + (b.push - end) * (1.0 - exp(-drag * age)) / drag;
  }
  if (r.swirl.x > 0.0) {
    let q = p * r.swirl.y - vec3f(0.0, now * r.swirl.z, 0.0);
    let n = vec3f(valueNoise(q), valueNoise(q + 31.4), valueNoise(q + 71.7)) * 2.0 - 1.0;
    p += n * r.swirl.x * (1.0 - exp(-age * 2.0));
  }
  if (r.ground.y > 0.5) { p.y = max(p.y, r.ground.x); }
  let q = vec4f(p, 1.0);
  return vec3f(dot(r.row0, q), dot(r.row1, q), dot(r.row2, q));
}
// From start over middle to end.
fn along(a: vec4f, b: vec4f, c: vec4f, t: f32, m: f32) -> vec4f {
  return select(mix(b, c, (t - m) / max(1.0 - m, 1e-4)), mix(a, b, t / max(m, 1e-4)), t < m);
}

fn lightAt(p: vec3f, n: vec3f, clip: vec4f, around: vec4f) -> vec3f {
  var c = textureSampleLevel(diffuseCube, smooth_, n, 0.0).rgb;
  if (field.knobs.x > 0.0) { c = c * around.a + around.rgb; }
  let depth = -(frame.view * vec4f(p, 1.0)).z;
  if (luma(frame.sunColor.rgb) > 0.0) {
    var lit = 1.0;
    var sun = frame.sunColor.rgb;
    if (frame.sunColor.w > 0.5) {
      var k = 0;
      while (k < 3 && depth > frame.splits[k]) { k++; }
      let q = (frame.cascades[k] * vec4f(p, 1.0)).xyz;
      let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
      if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)) && q.z > 0.0) {
        lit = textureSampleCompareLevel(sunMap, compare, uv, k, q.z);
        if (frame.sunColor.w > 1.5) { sun *= thinAt(uv, k, q.z).all_; }
      }
    }
    // Light goes around and through small clouds.
    c += sun * lit * (dot(n, frame.sunDir.xyz) * 0.4 + 0.6);
  }
  if (frame.clusters.z > 0.0 && clip.w > 0.0) {
    let uv = clamp(clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(0.9999));
    let slice = clamp(i32(log2(max(depth, 1e-4)) * frame.clusters.x + frame.clusters.y), 0, 23);
    let cell = u32(uv.x * 16.0) + u32(uv.y * 9.0) * 16u + u32(slice) * 144u;
    let first = clusters[cell * 2u];
    for (var j = 0u; j < min(clusters[cell * 2u + 1u], 24u); j++) {
      let l = lights[clusters[first + j]];
      let to = l.position - p;
      let away = length(to);
      if (away > l.reach) { continue; }
      var power = pow(saturate1(1.0 - pow(away / l.reach, 4.0)), 2.0) / max(away * away, 0.05);
      if (l.kind > 2.5) { power *= saturate1(dot(-to / away, l.direction)) * l.width * l.height; }
      else if (l.kind > 1.5) { let e = saturate1((dot(-to / away, l.direction) - l.cosOuter) * l.cosScale); power *= e * e; }
      c += l.color * power * (dot(n, to / away) * 0.4 + 0.6);
    }
  }
  return c;
}

@vertex fn moteVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Mote {
  let b = births[i];
  let index = b.bits >> 16u;
  let r = recipes[index];
  let now = r.life.z;
  let age = now - b.born;
  let life = mix(r.life.x, r.life.y, f32(b.bits & 0xffffu) / 65535.0);
  var out: Mote;
  if (age < 0.0 || age >= life) { return out; }
  let t = age / life;
  let own = hash33(b.place * 7.31 + b.push * 3.7 + vec3f(b.born * 11.3, f32(b.bits & 0xffffu) * 0.013, 1.7));
  let p = pathAt(r, b, age, now);
  let corner = vec2f(select(-1.0, 1.0, (v & 1u) == 1u), select(-1.0, 1.0, v >= 2u));
  var size = along(r.sizes.xxxx, r.sizes.yyyy, r.sizes.zzzz, t, r.turn.z).x * r.life.w * 0.5 * (1.0 + (own.x * 2.0 - 1.0) * r.sizes.w);
  let ortho = frame.clusters.w > 0.5;
  let ahead = -(frame.view * vec4f(p, 1.0)).z;
  if (ahead < frame.jitter.w && !ortho) { return out; }
  let sight = select(normalize(p - frame.eye.xyz), -vec3f(frame.view[0].z, frame.view[1].z, frame.view[2].z), ortho);
  var right = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x);
  var up = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
  // Nothing gets thinner than a pixel. It gets fainter instead, which looks the same and does not flicker.
  let pixel = select(ahead, 1.0, ortho) / frame.proj[1][1] * frame.size.w;
  var seen = 1.0;
  if (size < pixel) { seen = size / pixel; size = pixel; }
  let kind = u32(r.look.x);
  var angle = (own.y + own.z * 0.3) * 6.2831853 + r.turn.x * age * 6.2831853 * select(-1.0, 1.0, own.z > 0.5);
  if (r.turn.x == 0.0 && r.turn.y > 0.0) { angle = 0.0; }
  var a = corner.x * size;
  var c = corner.y * size;
  if (r.sheet.w > 0.5) { right = vec3f(1.0, 0.0, 0.0); up = vec3f(0.0, 0.0, -1.0); }
  if (kind == 5u) {
    // A piece of paper that tumbles through the air.
    let axis = normalize(own * 2.0 - 1.0 + vec3f(1e-3));
    let k = cos(angle); let s = sin(angle);
    let e0 = basis(axis)[0]; let e1 = basis(axis)[1];
    right = normalize(e0 * k + e1 * s);
    up = normalize(cross(axis, right) * 0.8 + axis * 0.6);
    c *= 0.62;
  } else if (r.turn.y > 0.0) {
    let gone = min(age, r.turn.y);
    let way = p - pathAt(r, b, age - gone, now);
    let flat_ = way - sight * dot(way, sight);
    let long = length(flat_);
    if (long > 1e-5) {
      up = flat_ / long;
      right = normalize(cross(sight, up));
      c = select(-size - long, size, corner.y > 0.0);
      // Flames turn a little, sparks never do.
      if (kind != 2u) { angle = 0.0; } else { angle = sin(angle) * 0.6; }
    }
  }
  if (kind != 5u && angle != 0.0) {
    let k = cos(angle); let s = sin(angle);
    let q = vec2f(a * k - c * s, a * s + c * k);
    a = q.x; c = q.y;
  }
  let world = p + right * a + up * c;
  let clip = frame.viewProj * vec4f(world, 1.0);
  out.position = clip;
  out.at = corner;
  out.world = world;
  out.recipe = index;
  if (r.turn.w > 0.0) { seen *= mix(1.0, pow(0.5 + 0.5 * sin(now * (3.0 + own.y * 7.0) + own.x * 6.28), 2.0) * 1.6, r.turn.w); }
  out.state = vec4f(t, own.z, seen, ahead);
  out.light = vec3f(1.0);
  out.around = vec4f(0.0, 0.0, 0.0, 1.0);
  if (field.knobs.x > 0.0) {
    let a = airLitAt(p);
    out.around = mix(out.around, vec4f(a.rest * (1.0 - a.open), a.open) * min(a.sure * 8.0, 1.0), field.knobs.x);
  }
  if (r.look.z > 0.0) {
    var n = normalize(right * corner.x + up * corner.y - sight * 0.8);
    if (kind == 5u) { n = normalize(cross(right, up)); n *= select(1.0, -1.0, dot(n, sight) > 0.0); }
    out.light = mix(vec3f(1.0), lightAt(p, n, frame.viewProj * vec4f(p, 1.0), out.around), r.look.z);
  }
  return out;
}

fn fogAt(world: vec3f) -> f32 {
  let density = frame.fogColor.w;
  if (density <= 0.0) { return 0.0; }
  let ray = world - frame.eye.xyz;
  let dist = max(length(ray) - frame.wind.w, 0.0);
  let x = frame.fog.x * ray.y / max(length(ray), 1e-4) * dist;
  let slope = select((1.0 - exp(-x)) / x, 1.0 - x * 0.5, abs(x) < 1e-3);
  return 1.0 - exp(-min(density * exp(-frame.fog.x * max(frame.eye.y, -20.0)) * dist * slope, 40.0));
}

@fragment fn moteFragment(in: Mote) -> @location(0) vec4f {
  let r = recipes[in.recipe];
  let t = in.state.x;
  let own = in.state.y;
  let p = in.at;
  let far = dot(p, p);
  let kind = u32(r.look.x);
  var c = along(r.start, r.middle, r.end, t, r.turn.z);
  var a = 0.0;
  if (r.sheet.z > 0.5) {
    let cells = r.sheet.xy;
    let n = floor(t * cells.x * cells.y);
    let uv = (p * vec2f(0.5, -0.5) + 0.5 + vec2f(n % cells.x, floor(n / cells.x))) / cells;
    let texel = textureSampleLevel(picture, smooth_, uv, 0.0);
    c = vec4f(c.rgb * texel.rgb, c.a);
    a = texel.a;
  } else if (kind == 0u) {
    a = saturate1(exp(-far * 3.5) - 0.03);
  } else if (kind == 1u) {
    // Thins out from the edges as it gets older.
    let n = fbm(vec3f(p * 1.5 + own * 37.0, t * 1.2 + own * 11.0), 4);
    a = smoothstep(0.0, 0.75, (1.0 - far) * (0.3 + 1.5 * n) - 0.12 - 0.25 * t);
  } else if (kind == 2u) {
    let n = fbm(vec3f(p.x * 1.6 + own * 31.0, p.y * 1.1 - t * 1.6, own * 17.0 + t), 3);
    let body = (1.0 - far) * (0.25 + 1.7 * n) - 0.1 - 0.45 * t * t;
    a = smoothstep(0.0, 0.6, body);
    // Cooler where it is thin.
    let heat = saturate1(t * 0.8 + (1.0 - a) * 0.35 + (own - 0.5) * 0.35 + (0.55 - n) * 1.2);
    c = vec4f(along(r.start, r.middle, r.end, heat, r.turn.z).rgb * mix(1.25, 0.35, heat), c.a);
  } else if (kind == 3u) {
    a = exp(-p.x * p.x * 5.0) * smoothstep(1.0, 0.7, abs(p.x)) * smoothstep(-1.0, 0.6, p.y) * smoothstep(1.0, 0.8, p.y);
  } else if (kind == 4u) {
    a = smoothstep(1.0, 0.45, sqrt(far));
  } else if (kind == 5u) {
    a = 1.0;
    // Bright paper in many colours, unless one was asked for.
    if (all(c.rgb == vec3f(1.0))) { c = vec4f(pow(saturate3(abs(fract(own * 7.0 + vec3f(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0), vec3f(1.6)) * 0.85 + 0.03, c.a); }
  } else if (kind == 6u) {
    a = smoothstep(1.0, 0.0, abs(p.x)) * smoothstep(-1.0, -0.2, p.y) * smoothstep(1.0, 0.9, p.y);
  } else if (kind == 7u) {
    let d = sqrt(far);
    a = smoothstep(0.62, 0.9, d) * smoothstep(1.0, 0.94, d);
  } else if (kind == 8u) {
    let d = sqrt(far);
    let shine = exp(-dot(p - vec2f(-0.38, 0.42), p - vec2f(-0.38, 0.42)) * 45.0);
    a = (smoothstep(0.55, 1.0, d) * 0.75 + 0.04) * smoothstep(1.0, 0.94, d) + shine;
    c = vec4f(mix(c.rgb, 0.6 + 0.4 * cos(6.28 * (d * 1.6 + own + p.y * 0.3) + vec3f(0.0, 2.1, 4.2)), 0.45 * (1.0 - shine)) + shine * 2.0, c.a);
  } else {
    let cross_ = abs(p.x * p.y);
    a = saturate1(exp(-cross_ * 60.0) * pow(saturate1(1.0 - sqrt(far)), 1.5) + exp(-far * 28.0));
  }
  a *= c.a * in.state.z;
  let solid = textureLoad(depthMap, vec2i(in.position.xy), 0);
  if (r.look.w > 0.0 && solid > 0.0 && frame.clusters.w < 0.5) { a *= saturate1((metres(solid) - in.state.w) / r.look.w); }
  // Fades before it would cover the whole view.
  if (frame.clusters.w < 0.5 && kind < 3u) { a *= smoothstep(0.05, 0.6, in.state.w); }
  if (a <= 0.0005) { discard; }
  let fog = fogAt(in.world);
  let cover = min(a, 1.0) * (1.0 - r.look.y);
  var air = frame.fogColor.rgb * textureSampleLevel(diffuseCube, smooth_, vec3f(0.0, 1.0, 0.0), 0.0).rgb;
  if (field.knobs.x > 0.0) { air = air * in.around.a + frame.fogColor.rgb * in.around.rgb; }
  return vec4f(c.rgb * in.light * a * (1.0 - fog) + air * fog * cover, cover);
}
fn saturate3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.0), vec3f(1.0)); }
