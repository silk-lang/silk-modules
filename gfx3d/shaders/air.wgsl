// What passes the translucent things in front of a place with the depth `z`, seen from the sun, see thin.wgsl. `gap` is
// how far away the last of them is, in depth, and 0 where nothing is. Needs `thinMap`.
struct Thin { all_: vec3f, straight: f32, gap: f32 }
fn thinColor(bits: u32, holes: u32) -> vec4f {
  return vec4f(vec3f(vec3u(bits, bits >> 5u, bits >> 11u) & vec3u(31u, 63u, 31u)) / vec3f(31.0, 63.0, 31.0), f32(holes & 15u) / 15.0);
}
fn thinAt(uv: vec2f, part: i32, z: f32) -> Thin {
  let size = vec2f(textureDimensions(thinMap));
  let t = textureLoad(thinMap, vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * size), part, 0);
  let behind = f32(t.x & 0xfffffu) / 1048575.0 - z;
  if (behind <= 0.0) { return Thin(vec3f(1.0), 1.0, 0.0); }
  // How far behind the first layer the others are, 0 for those that are not there.
  let near = unpack2x16float(t.y) / THIN_STEP;
  let last = unpack2x16float(t.z).x / THIN_STEP;
  var c = thinColor(t.z >> 16u, t.x >> 20u);
  var at = 0.0;
  if (near.x > 0.0 && behind > near.x) {
    c = thinColor(t.w, t.x >> 24u);
    at = near.x;
  }
  if (near.y > 0.0 && behind > near.y) {
    // Behind the last one all layers count. On the way there, about half of those after the second.
    let all_ = thinColor(t.w >> 16u, t.x >> 28u);
    c = select(sqrt(c * all_), all_, behind > last);
    at = select(near.y, last, behind > last);
  }
  return Thin(c.rgb * c.rgb, c.a * c.a, behind - at);
}
// Bounced light in the middle of the air, where fog and particles are. Needs field.wgsl, `fieldPoints`, `fieldSight`
// and `smooth_`.
// `rest` is the light that comes from surfaces, on average from all sides. `open` is how much of the sky is in sight: 1
// under a free sky, 0 in a closed room. `sure` is 0 where no point in sight knows anything, as inside of a rock.
struct AirLit { rest: vec3f, open: f32, sure: f32 }
fn airLitAt(place: vec3f) -> AirLit {
  let count = vec3i(field.counts.xyz);
  let last = field.levels[field.counts.w - 1u];
  // Behind the edge of the last grid the air goes on as it was there, and slowly takes the light of the sky.
  let room = (vec3f(field.counts.xyz) * 0.5 - 2.0) * last.spacing;
  let p = clamp(place, last.middle - room, last.middle + room);
  let beyond = smoothstep(0.0, 4.0, distance(p, place) / last.spacing);
  var sum = vec4f(0.0);
  var sure = 0.0;
  var left = 1.0;
  for (var level = 0u; level < field.counts.w && left > 0.01 && beyond < 1.0; level++) {
    let share = levelShare(level, p) * left;
    if (share <= 0.0) { continue; }
    left -= share;
    let l = field.levels[level];
    let g = p / l.spacing;
    let home = clamp(vec3i(floor(g)), l.first, l.first + count - 2);
    let f = clamp(g - vec3f(home), vec3f(0.0), vec3f(1.0));
    var here = vec4f(0.0);
    var total = 0.0;
    for (var i = 0; i < 8; i++) {
      let off = vec3i(i & 1, (i >> 1) & 1, i >> 2);
      let cell = home + off;
      let slot = slotOf(cell);
      let index = pointIndex(level, slot);
      let bits = fieldPoints[index].place;
      if (fieldPoints[index].cell != cellMark(level, cell) || fieldPoints[index].known == 0u || (bits & 1u) == 0u) { continue; }
      let t = mix(1.0 - f, f, vec3f(off));
      var w = t.x * t.y * t.z;
      // A point behind a wall knows nothing about this side of it.
      let to = p - (vec3f(cell) + shiftOf(bits)) * l.spacing;
      let away = max(length(to), 1e-6);
      let e = fieldFolded(to / away) * 0.5 + 0.5;
      let tile = vec2f(tileOf(level, slot));
      let seen = textureSampleLevel(fieldSight, smooth_, (tile * f32(SIGHT_TILE) + 1.0 + e * f32(SIGHT_TILE - 2u)) * field.sizes.zw, 0.0).rg;
      let spread = abs(seen.x * seen.x - seen.y);
      let gap = away / (l.spacing * 2.6) - seen.x + sqrt(spread);
      if (gap > 0.0) {
        let c = max(0.25 * spread / (0.25 * spread + gap * gap) - 0.3, 0.0) / 0.7;
        w *= c * c * c;
      }
      here += fieldPoints[index].air * w;
      total += w;
    }
    if (total <= 0.0) { continue; }
    // Where nearly all points are hidden, others on the way know better. The next grid does not: its points are
    // farther away, and often on the other side of a wall.
    let known = share * min(total * 8.0, 1.0);
    sum += here / total * known;
    sure += known;
  }
  sum /= max(sure, 1e-4);
  // Under a free sky half of all rays end at the ground.
  return AirLit(sum.rgb * (1.0 - beyond), mix(min(sum.a * 2.0, 1.0), 1.0, beyond), mix(sure, 1.0, beyond));
}
