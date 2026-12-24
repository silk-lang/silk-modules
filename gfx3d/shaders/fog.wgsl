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
      if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)) && q.z > 0.0) { lit = textureSampleCompareLevel(sunMap, compare, uv, k, q.z); }
      c += frame.sunColor.rgb * phase * lit;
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
  }
  // The rest of the way has plain sunlight.
  return sum + frame.sunColor.rgb * phase * max(air.covered - before, 0.0);
}
@fragment fn airFine(in: Screen) -> @location(0) vec4f { return vec4f(shafts(vec2i(in.position.xy), 20), 1.0); }
@fragment fn airHalf(in: Screen) -> @location(0) vec4f { return vec4f(shafts(vec2i(in.position.xy) * 2, 16), 1.0); }

fn fogOver(pixel: vec2i, lit: vec3f) -> vec4f {
  let air = airAt(pixel);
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
