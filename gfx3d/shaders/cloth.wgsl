// Woven cloth. Two sets of threads cross each other: the warp along V and the weft along U, with UVs in metres.
// A thread throws light in a cone around itself instead of into one mirror direction, which gives cloth
// its broad bands of light and its dark folds. After Sadeghi and others, "A Practical Microcylinder
// Appearance Model for Cloth Rendering" (2013).
struct Yarn { along: vec3f, share: f32, color: vec3f, width: f32 }

fn bell(x: f32, wide: f32) -> f32 { return exp(-x * x / (2.0 * wide * wide)) / (wide * 2.5066283); }
// Parts of threads that neighbours hide from the light or the eye. `a` and `b` are the cosines around the thread.
fn yarnOpen(a: f32, b: f32, together: f32) -> f32 {
  return mix(max(a, 0.0) * max(b, 0.0), max(min(a, b), 0.0), 0.5 * max(together, 0.0));
}

struct Cloth {
  n: vec3f, v: vec3f,
  warp: Yarn, weft: Yarn,
  // Reflection of a single fibre, the share of light that goes every way, and light through the cloth.
  gloss: f32, chalk: f32, thin: f32,
  throughTint: vec3f,
  // Threads that stand up from the cloth, like the pile of velvet.
  pile: bool,
}
// Light that a fibre throws back, more of it at a slant. Fibres that hardly shine do not do so at a slant either.
fn fibreShine(c: Cloth, x: f32) -> f32 { return c.gloss + (1.0 - c.gloss) * min(c.gloss * 34.0, 1.0) * pow(1.0 - saturate1(x), 5.0); }
// What one set of threads makes of light from `l`, per unit of light that arrives on the way to them.
fn yarnGlow(c: Cloth, y: Yarn, l: vec3f) -> vec3f {
  let si = clamp(dot(y.along, l), -0.999, 0.999);
  let sr = clamp(dot(y.along, c.v), -0.999, 0.999);
  let ci = sqrt(1.0 - si * si);
  let cr = sqrt(1.0 - sr * sr);
  if (c.pile) {
    // Upright threads hide each other, but for their tips. Light along the cloth finds their sides.
    let deep = saturate1(dot(c.n, l) * 1.5 + 0.1);
    let side = bell((asin(si) + asin(sr)) * 0.5, y.width);
    return y.color * (deep * ((1.0 - c.chalk) * side * 0.9 + c.chalk * saturate1(si) * 0.5) / max(ci + cr, 0.6));
  }
  let n = normalize(c.n - y.along * dot(c.n, y.along));
  let lp = (l - y.along * si) / ci;
  let vp = (c.v - y.along * sr) / cr;
  let turn = dot(lp, vp);
  let open = yarnOpen(dot(n, lp), dot(n, vp), turn);
  if (open <= 0.0) { return vec3f(0.0); }
  let half_ = sqrt(max(0.5 + 0.5 * turn, 0.0));
  let ti = asin(si);
  let tr = asin(sr);
  let across = cos((ti - tr) * 0.5);
  let off = (ti + tr) * 0.5;
  let f = fibreShine(c, across * half_);
  let skin = f * half_ * bell(off, y.width);
  let core = (1.0 - f) * (1.0 - f) * ((1.0 - c.chalk) * bell(off, y.width * 1.7) + c.chalk) / (ci + cr) * 0.55;
  return (vec3f(skin) + y.color * core) * (open * ci / max(across * across, 0.05));
}
fn clothGlow(c: Cloth, l: vec3f) -> vec3f { return yarnGlow(c, c.warp, l) * c.warp.share + yarnGlow(c, c.weft, l) * c.weft.share; }

// Light that comes through from the other side takes the colour of the threads twice.
// Most sunlight goes nearly straight on. Lamps are seen under all angles at once, so theirs is spread more evenly.
fn clothThrough(c: Cloth, l: vec3f, sun: bool) -> vec3f {
  let color = c.warp.color * c.warp.share + c.weft.color * c.weft.share;
  let forward = pow(saturate1(-dot(l, c.v)), 6.0);
  // Where a fold turns away, there is more thread on the way to the eye.
  let slant = mix(0.35, 1.1, smoothstep(0.3, 1.0, saturate1(dot(c.n, c.v))));
  let sent = select(0.7 + 1.6 * forward, CLOTH_EVEN * slant + CLOTH_AHEAD * forward, sun);
  return color * sqrt(color) * (saturate1(-dot(c.n, l)) * c.thin * sent / PI) * c.throughTint;
}

// The surroundings, seen in a few places on the cone of each thread.
fn yarnAround(c: Cloth, y: Yarn, smoothN: vec3f, near: Around) -> vec3f {
  let sr = clamp(dot(y.along, c.v), -0.999, 0.999);
  let cr = sqrt(1.0 - sr * sr);
  if (c.pile) { return near.soft * y.color * ((1.0 - c.chalk) * cr * cr * cr * 1.8); }
  let n = normalize(c.n - y.along * dot(c.n, y.along));
  let side = cross(y.along, n);
  let vp = (c.v - y.along * sr) / cr;
  var skin = vec3f(0.0);
  var core = vec3f(0.0);
  for (var i = 0; i < 5; i++) {
    let a = (f32(i) - 2.0) * 0.5236;
    let lp = n * cos(a) + side * sin(a);
    let turn = dot(lp, vp);
    let open = yarnOpen(cos(a), dot(n, vp), turn);
    let l = lp * cr - y.along * sr;
    let half_ = sqrt(max(0.5 + 0.5 * turn, 0.0));
    let f = fibreShine(c, cr * half_);
    let under = saturate1(1.0 + 3.0 * dot(l, smoothN));
    let seen = (textureSampleLevel(glossyCube, smooth_, l, clamp(1.8 + y.width * 4.0, 2.0, 5.0)).rgb * near.open + near.rest) * (open * under * 0.5236);
    skin += seen * f * half_;
    core += seen * (1.0 - f) * (1.0 - f);
  }
  return skin + core * y.color * ((1.0 - c.chalk) * 0.55 / (2.0 * cr));
}

fn litCloth(s: Surface, m: Material, v: vec3f, pixel: vec2f, receives: bool, solid: bool) -> vec4f {
  let depth = viewDepth(s.world);
  var c: Cloth;
  c.n = s.normal;
  c.v = v;
  c.gloss = m.yarn.w;
  c.chalk = m.yarn.x;
  c.thin = m.thin;
  c.throughTint = m.throughTint;
  let weft = normalize(s.tangent - s.normal * dot(s.tangent, s.normal));
  let warp = cross(s.normal, weft);
  var tint = s.color * (1.0 + s.weave.x);
  if (m.textile > 0.0) { tint = max(tint, vec3f(0.0)); }
  c.warp = Yarn(normalize(warp + s.normal * s.weave.y), s.weave.w, tint * m.warp.rgb, m.warp.w);
  c.pile = m.cloth.y > 1.0;
  if (c.pile) {
    // It leans one way, and dents turn it further.
    c.warp.along = normalize(s.smoothNormal + (s.normal - s.smoothNormal) * 3.0 + warp * 0.2);
    c.warp.share = 1.0;
  }
  c.weft = Yarn(normalize(weft + s.normal * s.weave.z), 1.0 - c.warp.share, tint * m.weft.rgb, m.weft.w);

  var light = vec3f(0.0);
  if (luma(frame.sunColor.rgb) > 0.0) {
    let l = frame.sunDir.xyz;
    let front = dot(s.smoothNormal, l) > 0.0;
    if (front || m.thin > 0.0) {
      var lit = 1.0;
      var sun = frame.sunColor.rgb;
      if (receives) {
        let side = select(-s.smoothNormal, s.smoothNormal, front);
        lit = sunShadow(s.world, side, depth, pixel);
        sun *= sunThrough(s.world, side, depth, pixel, lit, m.thin > 0.0).light;
      }
      light += (clothGlow(c, l) + clothThrough(c, l, true)) * sun * (PI * lit);
    }
  }
  if (frame.clusters.z > 0.0) {
    let at = clusterOf(pixel, depth);
    let start0 = clusters[at * 2u];
    let count = clusters[at * 2u + 1u];
    for (var i = 0u; i < count; i++) {
      let l = lights[clusters[start0 + i]];
      let to = l.position - s.world;
      let dist = length(to);
      if (dist > l.reach) { continue; }
      let window = saturate1(1.0 - pow(dist / l.reach, 4.0));
      var sum = vec3f(0.0);
      if (l.kind > 2.5) {
        // Four places on the panel that move every frame.
        let up = cross(l.right, l.direction);
        let shift = vec2f(noiseAt(pixel, frame.jitter.z), noiseAt(pixel.yx + 57.0, frame.jitter.z * 3.0));
        for (var k = 0; k < 4; k++) {
          let q = (vec2f(f32(k & 1), f32(k >> 1)) + shift) * 0.5 - 0.5;
          let ray = to + l.right * (l.width * q.x) + up * (l.height * q.y);
          let far = dot(ray, ray);
          let dir = ray / sqrt(far);
          let facing = saturate1(dot(-dir, l.direction));
          sum += (clothGlow(c, dir) + clothThrough(c, dir, false)) * (facing * l.width * l.height * 0.25 / max(far, 0.01));
        }
      } else {
        let dir = to / dist;
        var power = PI / max(dist * dist, 0.0001);
        if (l.kind > 1.5) {
          let a = saturate1((dot(-dir, l.direction) - l.cosOuter) * l.cosScale);
          power *= a * a * (3.0 - 2.0 * a);
        }
        sum = (clothGlow(c, dir) + clothThrough(c, dir, false)) * power;
      }
      if (luma(sum) <= 0.0) { continue; }
      if (receives) {
        let dir = to / dist;
        sum *= lampShadow(l, s.world, select(-s.smoothNormal, s.smoothNormal, dot(dir, s.smoothNormal) > 0.0), dir, pixel);
      }
      light += sum * l.color * window * window;
    }
  }

  let near = aroundAt(s.world, s.smoothNormal, v, s.normal, s.normal, 1.0, m.thin > 0.0);
  var open = s.occlusion;
  var bounce = vec3f(0.0);
  if (solid) {
    let g = textureLoad(bounceMap, vec2i(pixel), 0);
    open = min(open, mix(1.0, g.a, frame.effects.x));
    // Where every pixel looks around by itself, the points of the field have the light and `g` only the corners.
    bounce = select(g.rgb * frame.effects.z, vec3f(0.0), field.knobs.y > 0.5);
  }
  let color = c.warp.color * c.warp.share + c.weft.color * c.weft.share;
  // Light goes back and forth between folds and takes on more of the colour each time.
  let many = max(vec3f(open), ((open * (2.0404 * color - 0.3324) + (-4.7951 * color + 0.6417)) * open + (2.7552 * color + 0.6903)) * open);
  light += (yarnAround(c, c.warp, s.smoothNormal, near) * c.warp.share + yarnAround(c, c.weft, s.smoothNormal, near) * c.weft.share) * many * mix(open, 1.0, 0.5);
  light += color * (near.soft * many * c.chalk + bounce);
  if (m.thin > 0.0) { light += color * sqrt(color) * near.back * (m.thin * 0.7 * open) * c.throughTint; }
  if (m.edgeFuzz > 0.0) {
    let rim = 1.0 - saturate1(abs(dot(s.smoothNormal, v)));
    light += (light * 0.65 + near.soft * color * (0.2 * open)) * (m.edgeFuzz * rim * rim);
  }
  return vec4f(light * (1.0 - s.hidden) + s.glow, s.alpha);
}
