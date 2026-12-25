// Rays of light through the scene, see rays.silk. Needs common.wgsl and field.wgsl.
struct Light {
  position: vec3f, reach: f32,
  color: vec3f, kind: f32,
  direction: vec3f, cosOuter: f32,
  right: vec3f, cosScale: f32,
  size: f32, layer: f32, width: f32, height: f32,
}
struct TreeNode { lo0: vec3f, at0: u32, hi0: vec3f, count0: u32, lo1: vec3f, at1: u32, hi1: vec3f, count1: u32 }
struct Facet { corner: vec3f, color: u32, ab: vec3f, pad0: u32, ac: vec3f, pad1: u32 }
struct Body { inverse0: vec4f, inverse1: vec4f, inverse2: vec4f, color: vec3f, cover: f32, glow: vec3f, root: u32, first: u32, flags: u32, slack: f32, thin: f32 }
struct FieldPoint { needed: atomic<u32>, looks: u32, cell: u32, place: u32, mean: f32, moves: u32, known: u32, wanted: u32, air: vec4f }

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> field: Field;
@group(0) @binding(2) var<storage, read> nodes: array<TreeNode>;
@group(0) @binding(3) var<storage, read> facets: array<Facet>;
@group(0) @binding(4) var<storage, read> top: array<TreeNode>;
@group(0) @binding(5) var<storage, read> bodies: array<Body>;
@group(0) @binding(6) var<storage, read> lights: array<Light>;
@group(0) @binding(7) var<storage, read_write> fieldPoints: array<FieldPoint>;
@group(0) @binding(8) var smooth_: sampler;
@group(0) @binding(9) var skyCube: texture_cube<f32>;
@group(0) @binding(10) var fieldSoft: texture_2d<f32>;
@group(0) @binding(11) var fieldSight: texture_2d<f32>;

const AWAY = 1e20;
const NOTHING = 0xffffffffu;
const LEAF = 0x80000000u;

var<private> seed: u32;
fn random() -> f32 {
  seed = seed * 747796405u + 2891336453u;
  let w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
  return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0;
}

// A point that still stands for another cell knows nothing about this one. Asking for a point keeps it awake.
fn fieldStrange(level: u32, slot: vec3u, cell: vec3i) -> bool {
  let i = pointIndex(level, slot);
  atomicStore(&fieldPoints[i].needed, u32(frame.jitter.z) + 1u);
  return fieldPoints[i].cell != cellMark(level, cell) || fieldPoints[i].known == 0u;
}

struct Hit { t: f32, body: u32, facet: u32 }
fn entry(lo: vec3f, hi: vec3f, start: vec3f, inv: vec3f, far: f32) -> f32 {
  let a = (lo - start) * inv;
  let b = (hi - start) * inv;
  let near = min(a, b);
  let end = max(a, b);
  let t0 = max(max(near.x, near.y), max(near.z, 0.0));
  let t1 = min(min(end.x, end.y), min(end.z, far));
  return select(AWAY * 2.0, t0, t0 <= t1);
}
fn inverted(d: vec3f) -> vec3f { return 1.0 / select(d, select(vec3f(1e-20), vec3f(-1e-20), d < vec3f(0.0)), abs(d) < vec3f(1e-20)); }
fn refOf(at: u32, count: u32) -> u32 { return select(at | LEAF | (count << 28u), at, count == 0u); }

// For rays to the sun, which go on through translucent things: what is left of the light. Off for all others.
var<private> sifting = false;
var<private> sifted = vec3f(1.0);
fn bodyNormal(b: Body, f: Facet) -> vec3f {
  let c = cross(f.ab, f.ac);
  return normalize(b.inverse0.xyz * c.x + b.inverse1.xyz * c.y + b.inverse2.xyz * c.z);
}
// The nearest thing that a ray meets. For shadows, anything in the way will do.
fn follow(start: vec3f, dir: vec3f, far: f32, shadow: bool) -> Hit {
  var best = Hit(far, NOTHING, 0u);
  var stack: array<u32, 64>;
  var held = 0u;
  var inside = false;
  var base = 0u;
  var body = 0u;
  var o = start;
  var d = dir;
  let inv = inverted(dir);
  var i = inv;
  var now = 0u;
  var root = 0u;
  var first = 0u;
  var cover = 1.0;
  var slack = 0.0;
  var thin = 0.0;
  // Broken numbers must not stop the program.
  for (var steps = 0; steps < 2048; steps++) {
    if ((now & LEAF) == 0u) {
      var n: TreeNode;
      if (inside) { n = nodes[root + now]; } else { n = top[now]; }
      let t0 = entry(n.lo0, n.hi0, o, i, best.t);
      let t1 = entry(n.lo1, n.hi1, o, i, best.t);
      let a = refOf(n.at0, n.count0);
      let b = refOf(n.at1, n.count1);
      let swap_ = t1 < t0;
      if (max(t0, t1) < AWAY && held < 64u) {
        stack[held] = select(b, a, swap_);
        held++;
      }
      if (min(t0, t1) < AWAY) {
        now = select(a, b, swap_);
        continue;
      }
    } else if (!inside) {
      body = now & 0x0fffffffu;
      let w = bodies[body];
      if (!shadow || (w.flags & 2u) == 0u) {
        inside = true;
        base = held;
        root = w.root;
        first = w.first;
        cover = w.cover;
        slack = w.slack;
        thin = select(0.0, w.thin, sifting);
        o = vec3f(dot(w.inverse0, vec4f(start, 1.0)), dot(w.inverse1, vec4f(start, 1.0)), dot(w.inverse2, vec4f(start, 1.0)));
        // Not normalized, so distances stay those of the world.
        d = vec3f(dot(w.inverse0.xyz, dir), dot(w.inverse1.xyz, dir), dot(w.inverse2.xyz, dir));
        i = inverted(d);
        now = 0u;
        continue;
      }
    } else {
      let at = now & 0x0fffffffu;
      let count = (now >> 28u) & 7u;
      for (var k = at; k < at + count; k++) {
        let f = facets[first + k];
        let p = cross(d, f.ac);
        let det = dot(f.ab, p);
        if (det == 0.0) { continue; }
        let s = (o - f.corner) / det;
        let u = dot(s, p);
        let q = cross(s, f.ab);
        let v = dot(d, q);
        let t = dot(f.ac, q);
        if (u < 0.0 || v < 0.0 || u + v > 1.0 || t <= 0.0 || t >= best.t) { continue; }
        // Dense meshes are drawn finer than rays see them, so a ray may start just below these triangles.
        if (det < 0.0 && -det * t < slack * length(cross(f.ab, f.ac))) { continue; }
        if (thin > 0.0) {
          let b = bodies[body];
          let holes = 1.0 - cover;
          let soft = 1.0 - (1.0 - THIN_BEAM) * field.knobs.x;
          sifted *= holes + cover * sunPasses(b.color * unpack4x8unorm(f.color).rgb, thin, (b.flags & 4u) != 0u, abs(dot(bodyNormal(b, f), dir)), soft);
          if (luma(sifted) > 0.003) { continue; }
          best = Hit(t, body, first + k);
          return best;
        }
        // Leaves and nets have holes. How many is known, but not where.
        if (cover < 1.0 && random() >= cover) { continue; }
        best = Hit(t, body, first + k);
        if (shadow) { return best; }
      }
    }
    if (inside && held == base) {
      inside = false;
      o = start;
      d = dir;
      i = inv;
    }
    if (held == 0u) { break; }
    held--;
    now = stack[held];
  }
  return best;
}
fn clearWay(start: vec3f, dir: vec3f, far: f32) -> f32 { return select(0.0, 1.0, follow(start, dir, far, true).body == NOTHING); }

// Light of one lamp on a surface, without what is in the way. A panel shines from the point `at` on it.
fn lampOn(l: Light, p: vec3f, n: vec3f, at: vec3f) -> f32 {
  let to = at - p;
  let far = dot(to, to);
  let dist = sqrt(far);
  let away = distance(l.position, p);
  if (away > l.reach) { return 0.0; }
  let dir = to / max(dist, 1e-5);
  let window = saturate1(1.0 - pow(away / l.reach, 4.0));
  var power = window * window * saturate1(dot(n, dir));
  if (l.kind > 2.5) {
    let size = l.width * l.height;
    return power * saturate1(dot(-dir, l.direction)) * size / (PI * far + size * 0.5);
  }
  power /= max(far, 0.0001);
  if (l.kind > 1.5) {
    let c = saturate1((dot(-dir, l.direction) - l.cosOuter) * l.cosScale);
    power *= c * c * (3.0 - 2.0 * c);
  }
  return power;
}
// Light of the sun, `sun` times as strong, and of one lamp, chosen by how much it matters.
fn directOn(p: vec3f, n: vec3f, lift: f32, sun: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  let start = p + n * lift;
  let nl = dot(n, frame.sunDir.xyz);
  if (nl > 0.0 && luma(frame.sunColor.rgb) > 0.0) {
    var lit = 1.0;
    sifted = sun;
    if (frame.sunColor.w > 0.5) {
      let off = vogel(random(), 1.0, random()) * sin(frame.sunDir.w) * 0.7;
      sifting = true;
      lit = clearWay(start, normalize(basis(frame.sunDir.xyz) * vec3f(off, 1.0)), AWAY);
      sifting = false;
    }
    sum += frame.sunColor.rgb * sifted * (nl * lit);
  }
  let lamps = u32(field.turn0.w);
  if (lamps == 0u) { return sum; }
  // With very many lamps, a part of them has to do.
  let tries = min(lamps, 24u);
  let begin = u32(random() * f32(lamps));
  let jump = max(lamps / tries, 1u);
  var chosen = NOTHING;
  var spot = vec3f(0.0);
  var weight = 0.0;
  var total = 0.0;
  for (var k = 0u; k < tries; k++) {
    let index = (begin + k * jump) % lamps;
    let l = lights[index];
    var at = l.position;
    if (l.kind > 2.5) { at += l.right * (l.width * (random() - 0.5)) + cross(l.right, l.direction) * (l.height * (random() - 0.5)); }
    let w = lampOn(l, p, n, at) * luma(l.color);
    if (w <= 0.0) { continue; }
    total += w;
    if (random() * total < w) {
      chosen = index;
      spot = at;
      weight = w;
    }
  }
  if (chosen == NOTHING) { return sum; }
  let l = lights[chosen];
  var lit = 1.0;
  // Lamps without shadows end in a quarter.
  if (fract(l.kind) < 0.1) {
    var to = spot - start;
    if (l.kind < 2.5) { to += (vec3f(random(), random(), random()) - 0.5) * l.size; }
    let far = length(to);
    lit = clearWay(start, to / far, far * 0.999);
  }
  return sum + l.color * (lampOn(l, p, n, spot) * total / weight * f32(lamps) / f32(tries) * lit);
}

// What comes back along a ray. `t` is the way to the first thing, negative when that is seen from inside.
struct Seen { light: vec3f, t: f32 }
// `air` is a way from the start that nothing hides. In a corner, the ray itself is too short to get away from the wall.
// Glowing things that cast no shadow stand for a lamp that is there, too. Only mirrors see them.
fn lookAlong(start: vec3f, dir: vec3f, level: f32, mirror: bool, air: vec3f) -> Seen {
  let hit = follow(start, dir, AWAY, false);
  if (hit.body == NOTHING) { return Seen(textureSampleLevel(skyCube, smooth_, dir, level).rgb, AWAY); }
  let b = bodies[hit.body];
  let f = facets[hit.facet];
  var n = bodyNormal(b, f);
  if (dot(n, dir) > 0.0) {
    if ((b.flags & 1u) == 0u) { return Seen(vec3f(0.0), -hit.t); }
    n = -n;
  }
  let p = start + dir * hit.t;
  let color = b.color * unpack4x8unorm(f.color).rgb;
  var light = select(b.glow, vec3f(0.0), !mirror && (b.flags & 2u) != 0u);
  if (max(color.r, max(color.g, color.b)) > 0.0) {
    let lift = (length(p) + hit.t) * 1e-4 + 1e-4;
    var around = directOn(p, n, lift, vec3f(1.0));
    let more = fieldAt(p, n, air * max(field.levels[0].spacing * 0.4 - hit.t, 0.0) - dir * hit.t, n, n, false);
    around += more.soft;
    // Beyond the field, half of the sky is the best guess. Within it, points that know nothing yet start in the dark,
    // or a closed room would keep light that never came in.
    let beyond = 1.0 - levelShare(field.counts.w - 1u, p);
    if (beyond > 0.0) { around += textureSampleLevel(skyCube, smooth_, n, 5.0).rgb * (0.5 * min(beyond, 1.0 - more.sure)); }
    if (b.thin > 0.0) {
      // The other side lights this one. A part of the sunlight is in the coloured shadow already, but mirrors see all.
      let cloth = (b.flags & 4u) != 0u;
      // For cloth the same as clothThrough(), less the 0.7 below, which is for all light but the sun's.
      let forward = pow(saturate1(dot(frame.sunDir.xyz, dir)), 6.0);
      let slant = mix(0.35, 1.1, smoothstep(0.3, 1.0, abs(dot(n, dir))));
      let woven = select((1.0 - THIN_BEAM) * CLOTH_EVEN, CLOTH_EVEN * slant + CLOTH_AHEAD * forward, mirror) / 0.7;
      let sun = select(select(1.0 - THIN_BEAM, 1.0, mirror), woven, cloth);
      var back = directOn(p, -n, lift, vec3f(sun));
      let other = fieldAt(p, -n, dir * (field.levels[0].spacing * 0.4), -n, -n, false);
      back += other.soft;
      if (beyond > 0.0) { back += textureSampleLevel(skyCube, smooth_, -n, 5.0).rgb * (0.5 * min(beyond, 1.0 - other.sure)); }
      light += select(color, color * sqrt(color) * 0.7, cloth) * back * b.thin;
      around *= 1.0 - b.thin;
    }
    light += color * around;
  }
  return Seen(light, hit.t);
}
