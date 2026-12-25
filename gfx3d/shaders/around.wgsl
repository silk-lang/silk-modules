// Light around a place, for up to two directions: the average of what comes from there, and the share of open sky in it.
// `v` is the way to the eye, in full length.
struct FieldLit { soft: vec3f, softSky: f32, along: vec3f, alongSky: f32, sure: f32 }
fn fieldAt(p: vec3f, n: vec3f, v: vec3f, a: vec3f, b: vec3f, both: bool) -> FieldLit {
  var out = FieldLit(vec3f(0.0), 0.0, vec3f(0.0), 0.0, 0.0);
  let count = vec3i(field.counts.xyz);
  let ea = fieldFolded(a) * 0.5 + 0.5;
  let eb = fieldFolded(b) * 0.5 + 0.5;
  for (var level = 0u; level < field.counts.w; level++) {
    let share = levelShare(level, p) * (1.0 - out.sure);
    if (share <= 0.0) { continue; }
    let l = field.levels[level];
    let q = p + liftedBy(n, v, l.spacing);
    let g = q / l.spacing;
    let home = clamp(vec3i(floor(g)), l.first, l.first + count - 2);
    let f = clamp(g - vec3f(home), vec3f(0.0), vec3f(1.0));
    let most = l.spacing * 2.6;
    var soft = vec4f(0.0);
    var along = vec4f(0.0);
    var total = 0.0;
    for (var i = 0; i < 8; i++) {
      let off = vec3i(i & 1, (i >> 1) & 1, i >> 2);
      let cell = home + off;
      let slot = slotOf(cell);
      if (fieldStrange(level, slot, cell)) { continue; }
      let tile = vec2f(tileOf(level, slot));
      let bits = vec2u(textureLoad(fieldSight, vec2i(tile) * i32(SIGHT_TILE), 0).ba);
      let place = bits.x | (bits.y << 11u);
      if ((place & 1u) == 0u) { continue; }
      let at = (vec3f(cell) + shiftOf(place)) * l.spacing;
      let t = max(mix(1.0 - f, f, vec3f(off)), vec3f(0.001));
      // Points behind the surface count for little.
      let x = dot(normalize(at - p + n * 1e-6), n) * 0.5 + 0.5;
      var w = x * x + 0.2;
      // So do points that something hides.
      let to = q - at;
      let away = max(length(to), 1e-6);
      let e = fieldFolded(to / away) * 0.5 + 0.5;
      let seen = textureSampleLevel(fieldSight, smooth_, (tile * f32(SIGHT_TILE) + 1.0 + e * f32(SIGHT_TILE - 2u)) * field.sizes.zw, 0.0).rg;
      let r = away / most;
      if (r > seen.x) {
        let spread = abs(seen.x * seen.x - seen.y);
        let gap = r - seen.x;
        // The low end is cut off: where distances vary much, as along a roof, light would leak through.
        let c = max(spread / (spread + gap * gap) - 0.3, 0.0) / 0.7;
        w *= max(0.001, c * c * c);
      }
      w = max(w, 1e-5);
      if (w < 0.2) { w *= w * w / 0.04; }
      w *= t.x * t.y * t.z;
      soft += textureSampleLevel(fieldSoft, smooth_, (tile * f32(SOFT_TILE) + 1.0 + ea * f32(SOFT_TILE - 2u)) * field.sizes.xy, 0.0) * w;
      if (both) { along += textureSampleLevel(fieldSoft, smooth_, (tile * f32(SOFT_TILE) + 1.0 + eb * f32(SOFT_TILE - 2u)) * field.sizes.xy, 0.0) * w; }
      total += w;
    }
    // Where all points are inside of things, the next grid may know more. The sky must not take over just because
    // the points in sight are far away, or it would shine through corners.
    if (total <= 0.0) { continue; }
    let sure = share;
    soft /= total;
    along /= total;
    // The pictures hold square roots.
    out.soft += soft.rgb * soft.rgb * sure;
    out.softSky += soft.a * sure;
    out.along += along.rgb * along.rgb * sure;
    out.alongSky += along.a * sure;
    out.sure += sure;
    if (out.sure > 0.99) { break; }
  }
  return out;
}
