// Light that has bounced around, kept at points in the air. The points sit on grids around the camera, each twice as
// coarse as the one inside of it. Every point knows the light from all directions, and how far it can see.
// After Majercik and others, "Dynamic Diffuse Global Illumination with Ray-Traced Irradiance Fields" (2019) and
// "Scaling Probe-Based Real-Time Dynamic Global Illumination for Production" (2021).
struct FieldLevel { first: vec3i, spacing: f32, middle: vec3f, mark: u32 }
struct Field {
  levels: array<FieldLevel, 4>,
  counts: vec4u,  // points along x, y and z, and grids
  knobs: vec4f,   // share of the field in the light, 1 when every pixel looks around by itself, rays per point, most looks that count
  turn0: vec4f,   // a new turn for the rays in every frame. w: lamps, in view and out of it
  turn1: vec4f,   // w: how many points may look again in one frame
  turn2: vec4f,   // w: one of so many points looks around although nobody needs it
  lo: vec4f,      // where things are. w: frames that a point stays needed
  hi: vec4f,      // w: rays per pixel
  sizes: vec4f,   // one over the sizes of both pictures
}
const SOFT_TILE = 8u;
const SIGHT_TILE = 16u;
// How far a point moves away from walls, in parts of the spacing.
const FIELD_SHIFT = 0.45;

fn fieldSigns(v: vec2f) -> vec2f { return select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
// Directions as places in a square.
fn fieldFolded(d: vec3f) -> vec2f {
  let p = d.xy / (abs(d.x) + abs(d.y) + abs(d.z));
  return select((1.0 - abs(p.yx)) * fieldSigns(p), p, d.z >= 0.0);
}
fn fieldUnfolded(e: vec2f) -> vec3f {
  var v = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  if (v.z < 0.0) { v = vec3f((1.0 - abs(v.yx)) * fieldSigns(v.xy), v.z); }
  return normalize(v);
}
// The grids stay in place while the camera moves: a point that falls out at one end comes back at the other.
fn slotOf(cell: vec3i) -> vec3u {
  let n = vec3i(field.counts.xyz);
  return vec3u((cell % n + n) % n);
}
fn cellOf(level: u32, slot: vec3u) -> vec3i {
  let n = vec3i(field.counts.xyz);
  let first = field.levels[level].first;
  return first + ((vec3i(slot) - first) % n + n) % n;
}
fn pointIndex(level: u32, slot: vec3u) -> u32 {
  return ((level * field.counts.y + slot.y) * field.counts.z + slot.z) * field.counts.x + slot.x;
}
struct FieldPlace { level: u32, slot: vec3u }
fn placeOf(index: u32) -> FieldPlace {
  let n = field.counts;
  let row = index / n.x;
  let sheet = row / n.z;
  return FieldPlace(sheet / n.y, vec3u(index % n.x, sheet % n.y, row % n.z));
}
fn tileOf(level: u32, slot: vec3u) -> vec2u { return vec2u(slot.x + slot.z * field.counts.x, slot.y + level * field.counts.y); }
// Which cell a point stands for right now.
fn cellMark(level: u32, cell: vec3i) -> u32 {
  let c = vec3u(cell);
  return ((c.x * 73856093u) ^ (c.y * 19349663u) ^ (c.z * 83492791u) ^ field.levels[level].mark) | 1u;
}
// Where a point went to and whether it is of use, as 22 bits in two numbers that a 16-bit float holds exactly.
fn packPlace(shift: vec3f, awake: bool) -> u32 {
  let q = vec3u(clamp(round(shift / FIELD_SHIFT * 63.0) + 64.0, vec3f(1.0), vec3f(127.0)));
  return select(0u, 1u, awake) | (q.x << 1u) | (q.y << 8u) | (q.z << 15u);
}
fn shiftOf(bits: u32) -> vec3f { return (vec3f(vec3u(bits >> 1u, bits >> 8u, bits >> 15u) & vec3u(127u)) - 64.0) / 63.0 * FIELD_SHIFT; }

// How much of the light at a place comes from one grid. It fades out at the edges.
fn levelShare(level: u32, p: vec3f) -> f32 {
  let l = field.levels[level];
  let half_ = (vec3f(field.counts.xyz) * 0.5 - 1.0) * l.spacing;
  let e = 1.0 - clamp((abs(p - l.middle) - (half_ - l.spacing)) / l.spacing, vec3f(0.0), vec3f(1.0));
  return e.x * e.y * e.z;
}
// Away from the surface and towards the eye, so that a wall does not hide its own light. `v` goes no further than the
// eye, because there may be another wall behind it.
fn liftedBy(n: vec3f, v: vec3f, spacing: f32) -> vec3f {
  let l = 0.225 * spacing;
  return n * (0.2 * l) + v * min(0.8 * l / max(length(v), 1e-6), 1.0);
}
// Even directions in all ways, turned anew in every frame.
fn fieldSpread(i: u32, n: u32) -> vec3f {
  let z = 1.0 - (2.0 * f32(i) + 1.0) / f32(n);
  let a = 2.0 * PI * fract(f32(i) * 0.61803398875);
  let r = sqrt(max(1.0 - z * z, 0.0));
  let d = vec3f(r * cos(a), r * sin(a), z);
  return vec3f(dot(field.turn0.xyz, d), dot(field.turn1.xyz, d), dot(field.turn2.xyz, d));
}
