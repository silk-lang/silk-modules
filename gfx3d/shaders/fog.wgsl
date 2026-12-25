// Light in the air, between the camera and the solid surfaces.
struct Air { dir: vec3f, dist: f32, covered: f32 }
fn airAt(pixel: vec2i) -> Air {
  let uv = (vec2f(pixel) + 0.5) * frame.size.zw;
  let d = textureLoad(depthMap, pixel, 0);
  let far = select(1e6, 400.0 + 1500.0 * saturate1(frame.fog.x * 10.0), d <= 0.0);
  let ray = worldAt(uv, max(d, 1e-6)) - frame.eye.xyz;
  let dir = normalize(ray);
  let dist = min(length(ray), far);
  return Air(dir, dist, fogAmount(frame.eye.xyz + dir * dist, far));
}
// How far away the air in front has covered so much: fogAmount() backwards.
fn fogReach(dir: vec3f, amount: f32) -> f32 {
  let k = frame.fog.x * dir.y;
  let x = -log(max(1.0 - amount, 1e-6)) / (frame.fogColor.w * exp(-frame.fog.x * max(frame.eye.y, -20.0)));
  return frame.wind.w + select(-log(max(1.0 - k * x, 1e-6)) / k, x, abs(k * x) < 1e-3);
}
// Light that the air on the way to a place sends to the eye, on average, without what comes straight from the sun and
// from lamps when those are walked through apart. Without the light field all air is under a free sky. `covered` is how
// much this air hides. Each look stands for the same share of it, so a few are enough.
fn airLight(dir: vec3f, dist: f32, covered: f32, noise: f32, looks: i32) -> vec3f {
  let sky = fogLight(dir);
  if (field.knobs.x <= 0.0 || covered <= 0.0) { return sky; }
  let way = wayOf(dir);
  let start = frame.eye.xyz + (dir - way) * dist;
  var sum = vec3f(0.0);
  var sure = 1e-3;
  for (var i = 0; i < looks; i++) {
    let t = min(fogReach(dir, covered * (f32(i) + noise) / f32(looks)), dist);
    let a = airLitAt(start + way * t);
    sum += (sky * a.open + frame.fogColor.rgb * a.rest * (1.0 - a.open)) * a.sure;
    sure += a.sure;
  }
  return mix(sky, sum / sure, field.knobs.x);
}
// One look into the shadow map is enough for air, because every picture point asks many times.
fn lampReaches(l: Light, p: vec3f) -> f32 {
  if (l.layer < 0.0) { return 1.0; }
  let q = lampSpot(l, p, p);
  if (q.w < 0.0) { return 1.0; }
  return textureSampleCompareLevel(lampMap, compare, clamp(q.xy, vec2f(0.0), vec2f(1.0)), i32(q.w), q.z);
}
// Walks along the view ray and asks which light reaches the air there.
fn shafts(pixel: vec2i, steps: i32) -> vec3f {
  let air = airAt(pixel);
  let at = vec2f(pixel) + 0.5;
  let reach = min(air.dist, 60.0);
  let noise = noiseAt(at + 7.0, frame.jitter.z);
  let g = frame.fog.z;
  let mu = dot(air.dir, frame.sunDir.xyz);
  let phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.25;
  var before = 0.0;
  var sum = vec3f(0.0);
  var last = vec3f(0.0);
  for (var i = 0; i < steps; i++) {
    let f = (f32(i) + noise) / f32(steps);
    let p = frame.eye.xyz + air.dir * reach * f * f;
    let thick = fogAmount(p, 1e6);
    let gain = max(thick - before, 0.0);
    before = thick;
    if (gain <= 0.0) { continue; }
    let depth = viewDepth(p);
    var c = vec3f(0.0);
    if (frame.sunColor.w > 0.5) {
      var k = 0;
      while (k < 3 && depth > frame.splits[k]) { k++; }
      let q = (frame.cascades[k] * vec4f(p, 1.0)).xyz;
      let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
      var lit = 1.0;
      var sun = frame.sunColor.rgb;
      if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)) && q.z > 0.0) {
        lit = textureSampleCompareLevel(sunMap, compare, uv, k, q.z);
        if (frame.sunColor.w > 1.5) { sun *= thinAt(uv, k, q.z).all_; }
      }
      c += sun * phase * lit;
    }
    if (frame.clusters.z > 0.0) {
      let cell = clusterOf(at, depth);
      let start0 = clusters[cell * 2u];
      for (var j = 0u; j < min(clusters[cell * 2u + 1u], 16u); j++) {
        let l = lights[clusters[start0 + j]];
        let to = l.position - p;
        let away = length(to);
        if (away > l.reach) { continue; }
        var power = pow(saturate1(1.0 - pow(away / l.reach, 4.0)), 2.0) / max(away * away, 0.02);
        if (l.kind > 2.5) { power *= saturate1(dot(-to / away, l.direction)) * l.width * l.height; }
        else {
          if (l.kind > 1.5) { let e = saturate1((dot(-to / away, l.direction) - l.cosOuter) * l.cosScale); power *= e * e; }
          if (power > 0.0) { power *= lampReaches(l, p); }
        }
        c += l.color * power * 0.25;
      }
    }
    sum += c * gain;
    last = c;
  }
  let sunny = frame.sunColor.rgb * phase;
  if (field.knobs.x <= 0.0) {
    // The rest of the way has plain sunlight.
    return sum + sunny * max(air.covered - before, 0.0);
  }
  // After the last step it goes on as there. What lies beyond has sunlight as far as it is under the sky.
  let walked = select(air.covered, fogAmount(frame.eye.xyz + air.dir * reach, 1e6), air.dist > reach);
  sum += last * max(walked - before, 0.0);
  let rest = air.covered - walked;
  if (rest > 1e-3) {
    let far = airLitAt(frame.eye.xyz + air.dir * min(fogReach(air.dir, air.covered - rest * 0.5), air.dist));
    sum += sunny * rest * mix(1.0, far.open * min(far.sure * 8.0, 1.0), field.knobs.x);
  }
  return sum;
}
// With the light field, the picture holds all light of the air, over how much the air hides. That changes little from
// pixel to pixel, also where the distance leaps.
fn airOf(in: Screen, part: i32, steps: i32, looks: i32) -> vec4f {
  let pixel = vec2i(in.position.xy) * part;
  if (field.knobs.x <= 0.0) { return vec4f(shafts(pixel, steps), 1.0); }
  let air = airAt(pixel);
  if (air.covered <= 0.0) { return vec4f(0.0); }
  var light = airLight(air.dir, air.dist, air.covered, noiseAt(in.position.xy + 23.0, frame.jitter.z), looks);
  if (frame.fog.y > 0.0) { light += frame.fogColor.rgb * shafts(pixel, steps) * (frame.fog.y / max(air.covered, 1e-4)); }
  return vec4f(light, 1.0);
}
@fragment fn airFine(in: Screen) -> @location(0) vec4f { return airOf(in, 1, 20, 6); }
@fragment fn airHalf(in: Screen) -> @location(0) vec4f { return airOf(in, 2, 16, 4); }

fn fogOver(pixel: vec2i, lit: vec3f) -> vec4f {
  let air = airAt(pixel);
  if (field.knobs.x > 0.0) { return vec4f(lit * air.covered, 1.0 - air.covered); }
  return vec4f(fogLight(air.dir) * air.covered + frame.fogColor.rgb * lit * frame.fog.y, 1.0 - air.covered);
}
@fragment fn fogPlain(in: Screen) -> @location(0) vec4f { return fogOver(vec2i(in.position.xy), vec3f(0.0)); }
@fragment fn fogFine(in: Screen) -> @location(0) vec4f {
  let at = vec2i(in.position.xy);
  return fogOver(at, textureLoad(colorMap, at, 0).rgb);
}
@fragment fn fogHalf(in: Screen) -> @location(0) vec4f {
  // Neighbours at the same distance share what they found.
  let at = vec2i(in.position.xy);
  let z = metres(textureLoad(depthMap, at, 0));
  let last = (vec2i(frame.size.xy) - 1) / 2;
  let home = (at + 1) / 2;
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var y = -2; y <= 1; y++) {
    for (var x = -2; x <= 1; x++) {
      let q = clamp(home + vec2i(x, y), vec2i(0), last);
      let e = metres(textureLoad(depthMap, q * 2, 0));
      let w = exp(-abs(e - z) / (z * 0.1)) + 1e-4;
      sum += textureLoad(colorMap, q, 0).rgb * w;
      total += w;
    }
  }
  return fogOver(at, sum / total);
}
