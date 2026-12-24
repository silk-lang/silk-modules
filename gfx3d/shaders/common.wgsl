const PI = 3.14159265;

struct Frame {
  view: mat4x4f, proj: mat4x4f, viewProj: mat4x4f, invViewProj: mat4x4f, prevViewProj: mat4x4f, steadyViewProj: mat4x4f,
  cascades: array<mat4x4f, 4>,
  // World size of a shadow texel per cascade, and where each cascade ends.
  texels: vec4f, splits: vec4f,
  eye: vec4f,       // w: seconds
  size: vec4f,      // width, height and their inverses
  jitter: vec4f,    // xy in clip space, frame number, near plane
  sunDir: vec4f,    // w: angular radius
  sunColor: vec4f,  // light at the ground, w: 1 when it casts shadows
  sunSpace: vec4f,  // light above the air, w: haze
  skyTop: vec4f,    // w: clouds
  skyHorizon: vec4f,// w: stars
  skyGround: vec4f, // w: intensity
  skyKey: vec4f,    // w: kind
  skyRim: vec4f,    // w: turn
  fogColor: vec4f,  // w: density
  fog: vec4f,       // falloff, shafts, forward, far plane
  clusters: vec4f,  // slice scale, slice bias, lights, 1 when orthographic
  wind: vec4f,      // w: where fog starts, in metres
  effects: vec4f,   // occlusion, reflections, bounce, 1 when a previous frame exists
  whole: vec4f,     // like size, of the finished picture: larger when Effects.scale is below 1
}

struct View { viewProj: mat4x4f, eye: vec4f }

struct Object {
  now0: vec4f, now1: vec4f, now2: vec4f,
  old0: vec4f, old1: vec4f, old2: vec4f,
  tint: u32, material: u32, flags: u32, joints: u32,
  oldJoints: u32, morphs: u32, weights: u32, sway: f32,
}

struct Material {
  color: vec4f,
  metal: f32, rough: f32, normals: f32, cutoff: f32,
  glow: vec3f, ior: f32,
  coat: f32, coatRough: f32, transmit: f32, thick: f32,
  sheen: vec4f, absorb: vec4f,
  film: f32, filmThickness: f32, brushed: f32, brushedTurn: f32,
  scatter: vec4f, uv: vec4f, custom: vec4f,
  mode: u32, bits: u32, shader: u32, thin: f32,
  pad1: vec4u, pad2: vec4u,
  // Threads: colour and width of the band of light. Cloth: threads per metre, share of the warp, creases, holes.
  // Yarn: share of light that goes every way, how far threads bow, grain, gloss.
  warp: vec4f, weft: vec4f, cloth: vec4f, yarn: vec4f,
}

fn saturate1(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// Even noise that changes every frame and averages out over time.
fn noiseAt(p: vec2f, n: f32) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))) + (n % 1024.0) * 0.61803399);
}
fn hash12(p: vec2f) -> f32 {
  var q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn hash13(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
fn hash33(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
fn valueNoise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3f(1, 0, 0)), u.x), mix(hash13(i + vec3f(0, 1, 0)), hash13(i + vec3f(1, 1, 0)), u.x), u.y),
    mix(mix(hash13(i + vec3f(0, 0, 1)), hash13(i + vec3f(1, 0, 1)), u.x), mix(hash13(i + vec3f(0, 1, 1)), hash13(i + vec3f(1, 1, 1)), u.x), u.y), u.z);
}
// Noise and its slope.
fn slopeNoise(p: vec2f) -> vec3f {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let d = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let a = hash12(i);
  let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0));
  let e = a - b - c + hash12(i + vec2f(1.0, 1.0));
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + e * u.x * u.y, d * (vec2f(b, c) - a + e * u.yx));
}
fn fbm(p: vec3f, octaves: i32) -> f32 {
  var q = p;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < octaves; i++) {
    s += a * valueNoise(q);
    q = q * 2.03 + vec3f(17.1, 9.2, 3.7);
    a *= 0.5;
  }
  return s;
}
fn vogel(i: f32, n: f32, turn: f32) -> vec2f {
  let r = sqrt((i + 0.5) / n);
  let a = i * 2.3999632 + turn * 6.2831853;
  return r * vec2f(cos(a), sin(a));
}
fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
struct Screen { @builtin(position) position: vec4f, @location(0) uv: vec2f }
fn corner(i: u32) -> Screen {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Screen(vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0.0, 1.0), uv);
}
@vertex fn fullscreen(@builtin(vertex_index) i: u32) -> Screen { return corner(i); }
// Metres in front of the camera, from a depth buffer value.
fn metres(d: f32) -> f32 { return frame.proj[3][2] / max(d + frame.proj[2][2], 1e-7); }
fn worldAt(uv: vec2f, d: f32) -> vec3f {
  let p = frame.invViewProj * vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), d, 1.0);
  return p.xyz / p.w;
}
