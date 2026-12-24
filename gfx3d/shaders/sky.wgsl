// Needs common.wgsl and `frame`.
const EARTH = 6360000.0;
const RAYLEIGH = vec3f(5.802e-6, 13.558e-6, 33.1e-6);
const OZONE = vec3f(0.65e-6, 1.881e-6, 0.085e-6);

fn shellDistance(h: f32, mu: f32, top: f32) -> f32 {
  let r = EARTH + h;
  let d = r * r * (mu * mu - 1.0) + top * top;
  return max(-r * mu + sqrt(max(d, 0.0)), 0.0);
}
// How much air of a layer that thins out over `scale` metres lies along a ray to space.
fn airMass(h: f32, mu: f32, scale: f32) -> f32 {
  let r = (EARTH + h) / scale;
  let c = sqrt(1.5707963 * r);
  let up = c / ((c - 1.0) * max(mu, 0.0) + 1.0);
  return scale * exp(-h / scale) * up;
}
fn toSun(h: f32, mu: f32, mie: f32) -> vec3f {
  // The ground hides a sun below the horizon, softly.
  let dip = -sqrt(max(2.0 * h / EARTH, 0.0));
  let seen = smoothstep(dip - 0.02, dip + 0.01, mu);
  let m = max(mu, dip);
  return seen * exp(-(RAYLEIGH * airMass(h, m, 8000.0) + vec3f(mie * 1.11) * airMass(h, m, 1200.0) + OZONE * airMass(h, m, 15000.0)));
}
fn atmosphere(dir: vec3f, sun: vec3f) -> vec3f {
  let mie = 4.0e-6 * (0.3 + frame.sunSpace.w * 2.2);
  let start = 120.0;
  let d = normalize(vec3f(dir.x, max(dir.y, 0.0) + 0.0015, dir.z));
  let far = shellDistance(start, d.y, EARTH + 80000.0);
  let mu = dot(d, sun);
  let rayPhase = 0.0596831 * (1.0 + mu * mu);
  let g = 0.78;
  let miePhase = 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  var through = vec3f(1.0);
  var light = vec3f(0.0);
  var last = 0.0;
  for (var i = 1; i <= 14; i++) {
    let f = f32(i) / 14.0;
    let t = far * f * f;
    let step = t - last;
    let mid = (t + last) * 0.5;
    last = t;
    let h = sqrt((EARTH + start) * (EARTH + start) + mid * mid + 2.0 * (EARTH + start) * mid * d.y) - EARTH;
    let r = RAYLEIGH * exp(-h / 8000.0);
    let m = mie * exp(-h / 1200.0);
    let out = (r + vec3f(m * 1.11) + OZONE * max(0.0, 1.0 - abs(h - 25000.0) / 15000.0)) * step;
    let here = exp(-out);
    let s = toSun(h, sun.y, mie);
    // The last term stands for light that scattered more than once.
    let gain = (r * rayPhase + m * miePhase) * s + (r + m) * 0.0795775 * 0.9 * toSun(h, sun.y * 0.7 + 0.18, mie * 0.5) * smoothstep(-0.15, 0.1, sun.y);
    light += through * gain * step * (1.0 + here) * 0.5;
    through *= here;
  }
  return light * PI * frame.sunSpace.rgb;
}

fn cloudShape(p: vec2f, amount: f32) -> f32 {
  let q = vec3f(p + frame.wind.xz * frame.eye.w * 0.004, frame.eye.w * 0.004);
  let big = fbm(q, 5);
  return smoothstep(0.62 - amount * 0.42, 0.95 - amount * 0.35, big + 0.12 * valueNoise(q * 0.35));
}
fn clouds(dir: vec3f, sky: vec3f, sun: vec3f) -> vec3f {
  let amount = frame.skyTop.w;
  if (amount <= 0.0 || dir.y <= 0.015) { return sky; }
  let p = dir.xz / (dir.y + 0.12) * 1.6;
  let dense = cloudShape(p, amount);
  if (dense <= 0.0) { return sky; }
  let toward = cloudShape(p + sun.xz * 0.12, amount);
  let lit = exp(-toward * 1.6) * (0.6 + 0.4 * exp(-dense * 2.0));
  let glow = pow(saturate1(dot(dir, sun)), 12.0) * 0.8 * (1.0 - dense);
  let ambient = max(luma(sky), 0.02) * mix(vec3f(1.0), sky / max(luma(sky), 1e-4), 0.35);
  let color = frame.sunColor.rgb * (lit * 0.55 + glow) + ambient * 0.75;
  return mix(sky, color, dense * 0.92 * smoothstep(0.015, 0.16, dir.y));
}
fn stars(dir: vec3f) -> vec3f {
  if (frame.skyHorizon.w <= 0.0 || dir.y < 0.0) { return vec3f(0.0); }
  let p = dir * 190.0;
  let cell = floor(p);
  let r = hash33(cell);
  let d = length(fract(p) - 0.2 - 0.6 * r);
  let bright = pow(hash13(cell + 7.7), 28.0) * 5.0;
  let twinkle = 0.8 + 0.2 * sin(frame.eye.w * 3.0 + r.x * 40.0);
  let tone = mix(vec3f(1.0, 0.82, 0.68), vec3f(0.7, 0.82, 1.0), r.y);
  return tone * bright * twinkle * smoothstep(0.16, 0.0, d) * smoothstep(0.0, 0.2, dir.y) * frame.skyHorizon.w;
}
fn softbox(dir: vec3f, to: vec3f, size: vec2f, edge: f32) -> f32 {
  let z = dot(dir, to);
  if (z <= 0.0) { return 0.0; }
  let x = normalize(cross(vec3f(0, 1, 0), to));
  let y = cross(to, x);
  let q = abs(vec2f(dot(dir, x), dot(dir, y)) / z) - size;
  return smoothstep(edge, -edge, max(q.x, q.y));
}
fn turned(dir: vec3f, a: f32) -> vec3f { return vec3f(dir.x * cos(a) - dir.z * sin(a), dir.y, dir.x * sin(a) + dir.z * cos(a)); }

// Light that comes from a direction. `lit` adds what only reflections should see.
fn skyLight(dir: vec3f, lit: bool) -> vec3f {
  let kind = frame.skyKey.w;
  let sun = frame.sunDir.xyz;
  var c = vec3f(0.0);
  if (kind < 0.5) {
    c = atmosphere(dir, sun);
    c = clouds(dir, c, sun);
  } else {
    let up = dir.y;
    c = select(mix(frame.skyHorizon.rgb, frame.skyGround.rgb, smoothstep(0.0, 0.25, -up)),
      mix(frame.skyHorizon.rgb, frame.skyTop.rgb, pow(saturate1(up), 0.55)), up >= 0.0);
    if (kind < 1.5) { c = clouds(dir, c, sun); }
    else if (lit) {
      let d = turned(dir, frame.skyRim.w);
      c = c * (0.55 + 0.45 * smoothstep(-0.6, 0.9, up));
      c += frame.skyKey.rgb * softbox(d, normalize(vec3f(0.65, 0.75, 0.55)), vec2f(0.55, 0.38), 0.05);
      c += frame.skyRim.rgb * softbox(d, normalize(vec3f(-0.95, 0.35, -0.35)), vec2f(0.16, 0.85), 0.04);
      c += frame.skyRim.rgb * 0.6 * softbox(d, normalize(vec3f(0.85, 0.3, -0.75)), vec2f(0.12, 0.8), 0.04);
      c += mix(frame.skyKey.rgb, frame.skyRim.rgb, 0.4) * 0.35 * softbox(d, vec3f(0.02, 0.9998, 0.0), vec2f(0.9, 0.5), 0.2);
      c += frame.skyKey.rgb * 0.16 * softbox(d, normalize(vec3f(-0.6, 0.25, 0.8)), vec2f(0.6, 0.6), 0.35);
    }
  }
  c += stars(dir);
  return c * frame.skyGround.w;
}
// What the ground sends back, for directions below the horizon.
fn groundLight(up: vec3f) -> vec3f {
  return frame.skyGround.rgb * (frame.sunColor.rgb * max(frame.sunDir.y, 0.0) + up);
}
