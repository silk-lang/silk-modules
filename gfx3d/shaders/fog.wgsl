// Light in the air, between the camera and the solid surfaces.
@fragment fn fogMain(in: Screen) -> @location(0) vec4f {
  let d = textureLoad(depthMap, vec2i(in.position.xy), 0);
  let far = select(1e6, 400.0 + 1500.0 * saturate1(frame.fog.x * 10.0), d <= 0.0);
  let end = worldAt(in.uv, max(d, 1e-6));
  let ray = end - frame.eye.xyz;
  let dir = normalize(ray);
  let dist = min(length(ray), far);
  let covered = fogAmount(frame.eye.xyz + dir * dist, far);
  var light = fogLight(dir) * covered;
  if (frame.fog.y > 0.0) {
    // Walks along the view ray and asks which light reaches the air there.
    let reach = min(dist, 60.0);
    let noise = noiseAt(in.position.xy + 7.0, frame.jitter.z);
    let g = frame.fog.z;
    let mu = dot(dir, frame.sunDir.xyz);
    let phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.25;
    var before = 0.0;
    var last = 0.0;
    var sum = vec3f(0.0);
    for (var i = 0; i < 20; i++) {
      let f = (f32(i) + noise) / 20.0;
      let t = reach * f * f;
      let p = frame.eye.xyz + dir * t;
      let thick = fogAmount(p, 1e6);
      let gain = max(thick - before, 0.0);
      before = thick;
      last = t;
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
        let cell = clusterOf(in.position.xy, depth);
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
            if (power > 0.0) { power *= lampShadow(l, p, vec3f(0.0), to / away, in.position.xy); }
          }
          c += l.color * power * 0.25;
        }
      }
      sum += c * gain;
    }
    // The rest of the way has plain sunlight.
    sum += frame.sunColor.rgb * phase * max(covered - before, 0.0);
    light += frame.fogColor.rgb * sum * frame.fog.y;
  }
  return vec4f(light, 1.0 - covered);
}
