// Which points of the light field are needed, and what they learn from their rays. Needs common.wgsl and field.wgsl.
// `looks` counts in fifths. `needed` and `wanted` are the last frames in which a surface and the air asked for it.
// `air` is the light from surfaces that arrives there, on average from all sides, and the share of rays that see the sky.
struct FieldPoint { needed: atomic<u32>, looks: u32, cell: u32, place: u32, mean: f32, moves: u32, known: u32, wanted: atomic<u32>, air: vec4f }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> field: Field;
@group(0) @binding(2) var<storage, read_write> fieldPoints: array<FieldPoint>;
// Two numbers of groups for the next steps, how much work the points asked for before and do now, then the points.
@group(0) @binding(3) var<storage, read_write> choice: array<atomic<u32>>;
@group(0) @binding(4) var depthMap: texture_depth_2d;
@group(0) @binding(5) var facingMap: texture_2d<f32>;

@group(0) @binding(3) var<storage, read> chosen: array<u32>;
@group(0) @binding(6) var<storage, read> looks: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> texels: array<f32>;
@group(0) @binding(8) var softOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var sightOut: texture_storage_2d<rgba16float, write>;

// Asks for the points around a place in the air.
fn askInAir(p: vec3f) {
  let count = vec3i(field.counts.xyz);
  var sure = 0.0;
  for (var level = 0u; level < field.counts.w && sure < 0.99; level++) {
    let share = levelShare(level, p);
    if (share <= 0.0) { continue; }
    let l = field.levels[level];
    let home = clamp(vec3i(floor(p / l.spacing)), l.first, l.first + count - 2);
    for (var i = 0; i < 8; i++) {
      let slot = slotOf(home + vec3i(i & 1, (i >> 1) & 1, i >> 2));
      atomicStore(&fieldPoints[pointIndex(level, slot)].wanted, u32(frame.jitter.z) + 1u);
    }
    sure += share * (1.0 - sure);
  }
}
// Asks for the points around what the camera sees.
@compute @workgroup_size(8, 8) fn ask(@builtin(global_invocation_id) id: vec3u) {
  let turn = u32(frame.jitter.z) % 16u;
  let pixel = vec2i(id.xy * 4u + vec2u(turn & 3u, turn >> 2u));
  if (any(pixel >= vec2i(frame.size.xy))) { return; }
  let d = textureLoad(depthMap, pixel, 0);
  if (field.air.x > 0.0) {
    // Somewhere on the way there. More often nearby, where the points are closer to each other.
    let ray = worldAt((vec2f(pixel) + 0.5) * frame.size.zw, max(d, 1e-6)) - frame.eye.xyz;
    let last = field.levels[field.counts.w - 1u].spacing;
    let far = min(length(ray), length(vec3f(field.counts.xyz)) * last * 0.5);
    let u = hash13(vec3f(vec2f(pixel), frame.jitter.z % 1024.0));
    let dir = normalize(ray);
    let way = wayOf(dir);
    askInAir(frame.eye.xyz + (dir - way) * length(ray) + way * far * u * sqrt(u));
  }
  if (d <= 0.0) { return; }
  let p = worldAt((vec2f(pixel) + 0.5) * frame.size.zw, d);
  let n = normalize(textureLoad(facingMap, pixel, 0).xyz);
  let v = frame.eye.xyz - p;
  let count = vec3i(field.counts.xyz);
  var sure = 0.0;
  for (var level = 0u; level < field.counts.w; level++) {
    let share = levelShare(level, p);
    if (share <= 0.0) { continue; }
    let l = field.levels[level];
    let g = (p + liftedBy(n, v, l.spacing)) / l.spacing;
    let home = clamp(vec3i(floor(g)), l.first, l.first + count - 2);
    for (var i = 0; i < 8; i++) {
      let slot = slotOf(home + vec3i(i & 1, (i >> 1) & 1, i >> 2));
      atomicStore(&fieldPoints[pointIndex(level, slot)].needed, u32(frame.jitter.z) + 1u);
    }
    sure += share * (1.0 - sure);
    if (sure > 0.99) { break; }
  }
}
@compute @workgroup_size(1) fn begin() {
  atomicStore(&choice[3], atomicLoad(&choice[7]));
  atomicStore(&choice[7], 0u);
  atomicStore(&choice[0], 0u);
  atomicStore(&choice[1], u32(field.knobs.z) / 32u);
  atomicStore(&choice[2], 1u);
  atomicStore(&choice[4], 0u);
  atomicStore(&choice[5], 1u);
  atomicStore(&choice[6], 1u);
}
@compute @workgroup_size(64) fn choose(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  let all = field.counts.x * field.counts.y * field.counts.z * field.counts.w;
  if (index >= all) { return; }
  let here = placeOf(index);
  let l = field.levels[here.level];
  let cell = cellOf(here.level, here.slot);
  let at = vec3f(cell) * l.spacing;
  let now = u32(frame.jitter.z) + 1u;
  let last = atomicLoad(&fieldPoints[index].needed);
  let turn = index * 40503u % 65536u + now;
  let needed = last != 0u && now - last <= u32(field.lo.w);
  let asked = atomicLoad(&fieldPoints[index].wanted);
  let wanted = !needed && asked != 0u && now - asked <= u32(field.lo.w);
  // The rest looks around now and then, because glass and smoke may ask for any of them.
  let idle = turn % u32(field.turn2.w) == 0u && all3(at > field.lo.xyz - l.spacing * 1.5) && all3(at < field.hi.xyz + l.spacing * 1.5);
  if (!needed && !wanted && !idle) { return; }
  let mark = cellMark(here.level, cell);
  let fresh = fieldPoints[index].cell != mark;
  if (fresh) {
    fieldPoints[index].cell = mark;
    fieldPoints[index].looks = 0u;
    fieldPoints[index].place = packPlace(vec3f(0.0), true);
    fieldPoints[index].mean = 0.0;
    fieldPoints[index].moves = 0u;
    fieldPoints[index].known = 0u;
  }
  // The air may take four times as long. Nobody sees a point of it by itself. Both together keep to the budget.
  if (needed || wanted) { atomicAdd(&choice[7], select(4u, 1u, wanted)); }
  let every = max(u32(f32(atomicLoad(&choice[3])) / (field.turn1.w * select(4.0, 1.0, wanted))), 1u);
  if (!fresh && !idle && fieldPoints[index].looks > 8u && turn % every != 0u) { return; }
  let place = atomicAdd(&choice[0], 1u);
  atomicAdd(&choice[4], 1u);
  atomicStore(&choice[8u + place], index);
}
fn all3(v: vec3<bool>) -> bool { return all(v); }

// Texels at the edge of a tile repeat the ones that lie next to them on the sphere.
fn inTile(at: vec2u, tile: u32) -> vec3f {
  let last = tile - 1u;
  let n = tile - 2u;
  var q = at;
  let sideX = at.x == 0u || at.x == last;
  let sideY = at.y == 0u || at.y == last;
  if (sideX && sideY) { q = vec2u(select(1u, n, at.x == 0u), select(1u, n, at.y == 0u)); }
  else if (sideY) { q = vec2u(last - at.x, select(n, 1u, at.y == 0u)); }
  else if (sideX) { q = vec2u(select(n, 1u, at.x == 0u), last - at.y); }
  return fieldUnfolded((vec2f(q) - 0.5) / f32(n) * 2.0 - 1.0);
}

struct Lesson { place: u32, share: f32, awake: u32, pad: u32 }
var<workgroup> lesson: Lesson;

// What the rays say about the point itself: whether it is inside of something, and where it would see more.
fn study(index: u32, base: u32, rays: u32, spacing: f32) -> Lesson {
  let before = fieldPoints[index].place;
  let looks_ = fieldPoints[index].looks;
  var shift = shiftOf(before);
  var inside = 0u;
  var back = 1e20;
  var front = 1e20;
  var open = 0.0;
  var toBack = vec3f(0.0);
  var toFront = vec3f(0.0);
  var toOpen = vec3f(0.0);
  var outward = vec3f(0.0);
  var mean = 0.0;
  var air = vec4f(0.0);
  for (var i = 0u; i < rays; i++) {
    let r = looks[base + i];
    mean += luma(r.rgb);
    let d = fieldSpread(i, rays);
    if (r.w < 0.0) {
      inside++;
      if (-r.w < back) { back = -r.w; toBack = d; }
    } else {
      outward += d;
      air += select(vec4f(r.rgb, 0.0), vec4f(0.0, 0.0, 0.0, 1.0), r.w > 1e19);
      if (r.w < front) { front = r.w; toFront = d; }
      if (r.w > open) { open = r.w; toOpen = d; }
    }
  }
  mean /= f32(rays);
  let within = inside * 4u > rays;
  // The first looks find a good place. Later the point stays there, or its light would swim.
  let moves = fieldPoints[index].moves;
  var moved = false;
  if (moves < 6u) {
    let near = 0.2 * spacing;
    var to = shift * spacing;
    // On a surface, about half of the rays are inside: the open side is the way out.
    if (within && inside * 4u < rays * 3u) { to += normalize(outward + vec3f(1e-6)) * near; }
    else if (within) { to += toBack * (back + near * 0.5); }
    else if (front < near && dot(toFront, toOpen) <= 0.0) { to += toOpen * min(open, near); }
    let q = to / spacing;
    if (all(abs(q) < vec3f(FIELD_SHIFT)) && any(abs(q - shift) > vec3f(0.01))) {
      shift = q;
      moved = true;
    }
    fieldPoints[index].moves = moves + 1u;
  }
  // Something changed a lot: old looks count for less.
  let old = fieldPoints[index].mean;
  let steady = field.knobs.w > 1000.0;
  var n = min(f32(looks_) * 0.2, field.knobs.w);
  if (!steady && abs(mean - old) > 0.5 * max(mean, old)) { n = min(n, 6.0); }
  fieldPoints[index].mean = mix(old, mean, 1.0 / (n + 1.0));
  // The first looks come from a time when it was still dark, so a look adds less than one while the light spreads.
  // What the point saw from its old place counts for nothing.
  fieldPoints[index].looks = select(u32(n * 5.0) + select(2u, 5u, steady), 0u, moved);
  fieldPoints[index].known = 1u;
  fieldPoints[index].air = mix(fieldPoints[index].air, air / f32(max(rays - inside, 1u)), 1.0 / (n + 1.0));
  let place = packPlace(shift, !within);
  fieldPoints[index].place = place;
  return Lesson(place, 1.0 / (n + 1.0), u32(!within), 0u);
}

@compute @workgroup_size(16, 16) fn learn(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) id: vec3u,
    @builtin(local_invocation_index) k: u32) {
  let rays = u32(field.knobs.z);
  let index = chosen[8u + group.x];
  let base = group.x * rays;
  let here = placeOf(index);
  let spacing = field.levels[here.level].spacing;
  if (k == 0u) { lesson = study(index, base, rays, spacing); }
  let l = workgroupUniformLoad(&lesson);
  let tile = tileOf(here.level, here.slot);
  let most = spacing * 2.6;
  // The light from all around.
  if (all(id.xy < vec2u(SOFT_TILE))) {
    let n = inTile(id.xy, SOFT_TILE);
    var sum = vec4f(0.0);
    var total = 0.0;
    for (var i = 0u; i < rays; i++) {
      let r = looks[base + i];
      if (r.w < 0.0) { continue; }
      let w = max(dot(n, fieldSpread(i, rays)), 0.0);
      sum += vec4f(r.rgb, select(0.0, 1.0, r.w > 1e19)) * w;
      total += w;
    }
    let at = index * 1024u + (id.y * SOFT_TILE + id.x) * 4u;
    var c = vec4f(texels[at], texels[at + 1u], texels[at + 2u], texels[at + 3u]);
    if (total > 0.0) { c = mix(c, sum / total, l.share); }
    texels[at] = c.x;
    texels[at + 1u] = c.y;
    texels[at + 2u] = c.z;
    texels[at + 3u] = c.w;
    textureStore(softOut, tile * SOFT_TILE + id.xy, vec4f(sqrt(max(c.rgb, vec3f(0.0))), c.a));
  }
  // How far it is to the next thing, and how much that varies. Few rays go into such a narrow cone, sometimes none,
  // so every direction counts how much it knows.
  let n = inTile(id.xy, SIGHT_TILE);
  var sum = vec3f(0.0);
  var rough = vec3f(0.0);
  for (var i = 0u; i < rays; i++) {
    let c = max(dot(n, fieldSpread(i, rays)), 0.0);
    let d = min(abs(looks[base + i].w), most) / most;
    let one = vec3f(d, d * d, 1.0);
    rough += one * pow(c, 8.0);
    // Near things count for more. At the edge of a roof, half of the rays see the sky, and light would leak below it.
    let w = pow(c, 120.0) / (0.1 + d);
    if (w > 1e-4) { sum += one * w; }
  }
  let at = index * 1024u + 256u + k * 3u;
  let known = min(texels[at + 2u], (1.0 / l.share - 1.0) * f32(rays) / 120.0);
  var sight = vec2f(texels[at], texels[at + 1u]);
  // Until then a wider cone has to do.
  if (known <= 0.0) { sight = rough.xy / max(rough.z, 1e-6); }
  if (sum.z > 0.0) { sight = mix(sight, sum.xy / sum.z, sum.z / (known + sum.z)); }
  texels[at] = sight.x;
  texels[at + 1u] = sight.y;
  texels[at + 2u] = known + sum.z;
  textureStore(sightOut, tile * SIGHT_TILE + id.xy, vec4f(sight, f32(l.place & 2047u), f32(l.place >> 11u)));
}
