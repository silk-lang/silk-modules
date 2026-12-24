// Renders the sky into a cube, and filters the cube for rough reflections and
// for diffuse light. Needs common.wgsl.
struct Face { right: vec4f, up: vec4f, forward: vec4f }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> face: Face;
@group(0) @binding(2) var smooth_: sampler;
@group(0) @binding(3) var cube: texture_cube<f32>;
@group(0) @binding(4) var picture: texture_2d<f32>;

fn rayOf(uv: vec2f) -> vec3f {
  let p = uv * 2.0 - 1.0;
  return normalize(face.forward.xyz + face.right.xyz * p.x - face.up.xyz * p.y);
}
@fragment fn skyFace(in: Screen) -> @location(0) vec4f {
  let d = rayOf(in.uv);
  var c: vec3f;
  if (frame.skyKey.w > 2.5) {
    let t = turned(d, frame.skyRim.w);
    let uv = vec2f(atan2(t.x, -t.z) / (2.0 * PI) + 0.5, acos(clamp(t.y, -1.0, 1.0)) / PI);
    c = textureSampleLevel(picture, smooth_, uv, 0.0).rgb * frame.skyGround.w;
  } else {
    c = skyLight(d, true);
    if (frame.skyKey.w < 0.5 && d.y < 0.02) {
      let up = skyLight(vec3f(0.0, 1.0, 0.0), true);
      c = mix(c, groundLight(up), smoothstep(0.02, -0.06, d.y));
    }
  }
  return vec4f(min(c, vec3f(400.0)), 1.0);
}
@fragment fn halve(in: Screen) -> @location(0) vec4f { return textureSampleLevel(cube, smooth_, rayOf(in.uv), face.right.w); }

fn radical(i: u32) -> f32 { return f32(reverseBits(i)) * 2.3283064365386963e-10; }
@fragment fn glossy(in: Screen) -> @location(0) vec4f {
  let n = rayOf(in.uv);
  let rough = face.up.w;
  let a = rough * rough;
  let m = basis(n);
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var i = 0u; i < 48u; i++) {
    let u = vec2f((f32(i) + 0.5) / 48.0, radical(i));
    let c = sqrt((1.0 - u.x) / (1.0 + (a * a - 1.0) * u.x));
    let s = sqrt(1.0 - c * c);
    let h = m * vec3f(s * cos(u.y * 2.0 * PI), s * sin(u.y * 2.0 * PI), c);
    let l = 2.0 * dot(n, h) * h - n;
    let nl = dot(n, l);
    if (nl <= 0.0) { continue; }
    let q = c * c * (a * a - 1.0) + 1.0;
    let pdf = a * a / (PI * q * q) * 0.25;
    let lod = 0.5 * log2(6.0 * face.forward.w * face.forward.w / (4.0 * PI * 48.0 * pdf)) + 1.0;
    sum += textureSampleLevel(cube, smooth_, l, max(lod, 0.0)).rgb * nl;
    total += nl;
  }
  return vec4f(sum / max(total, 1e-4), 1.0);
}
@fragment fn diffuse(in: Screen) -> @location(0) vec4f {
  let m = basis(rayOf(in.uv));
  var sum = vec3f(0.0);
  for (var i = 0u; i < 256u; i++) {
    let u = vec2f((f32(i) + 0.5) / 256.0, radical(i));
    let r = sqrt(u.x);
    let l = m * vec3f(r * cos(u.y * 2.0 * PI), r * sin(u.y * 2.0 * PI), sqrt(1.0 - u.x));
    sum += textureSampleLevel(cube, smooth_, l, face.right.w).rgb;
  }
  return vec4f(sum / 256.0, 1.0);
}
