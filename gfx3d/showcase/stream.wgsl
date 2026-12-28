fn streamUV(point: vec3f) -> vec2f {
  let clip = frame.viewProj * vec4f(point, 1.0);
  return clip.xy / max(0.001, clip.w) * vec2f(0.5, -0.5) + 0.5;
}

fn streamDepth(uv: vec2f) -> f32 {
  let pixel = clamp(vec2i(uv * frame.size.xy), vec2i(0), vec2i(frame.size.xy) - 1);
  return textureLoad(depthMap, pixel, 0);
}

fn streamEdge(uv: vec2f) -> f32 {
  let radius = abs(uv - 0.5);
  return 1.0 - smoothstep(0.475, 0.5, max(radius.x, radius.y));
}

fn streamRay(point: vec3f, ray: vec3f, stride: f32, growth: f32, count: i32) -> vec3f {
  var near = 0.0;
  var far = stride;
  for (var index = 0; index < count; index++) {
    let probe = point + ray * far;
    let uv = streamUV(probe);
    if (viewDepth(probe) >= metres(streamDepth(uv))) {
      for (var refine = 0; refine < 5; refine++) {
        let middle = (near + far) * 0.5;
        let samplePoint = point + ray * middle;
        if (viewDepth(samplePoint) < metres(streamDepth(streamUV(samplePoint)))) {
          near = middle;
        } else {
          far = middle;
        }
      }
      let hit = point + ray * far;
      let coord = streamUV(hit);
      let error = abs(viewDepth(hit) - metres(streamDepth(coord)));
      let weight = streamEdge(coord) * (1.0 - smoothstep(0.04, 0.23, error / max(1.0, far)));
      return vec3f(coord, weight);
    }
    if (streamEdge(uv) <= 0.0) { break; }
    near = far;
    far = far * growth + stride;
  }
  return vec3f(streamUV(point), 0.0);
}

fn current(point: vec2f, time: f32, distanceToEye: f32) -> vec3f {
  let bend = 0.89 * sin(point.y * 0.36 + 0.4) + 0.36 * sin(point.y * 0.73);
  let flow = vec2f(point.x - bend, point.y - time * 0.34);
  let broad = slopeNoise(flow * vec2f(1.8, 3.2));
  let skew = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let chop = slopeNoise(skew * flow * vec2f(6.3, 10.0) + broad.x * 0.6 + time * 0.49);
  let fine = slopeNoise(flow * vec2f(18.0, 32.0) + chop.x * 0.47 + time * 2.5);
  let slope = broad.yz * 0.035 + transpose(skew) * chop.yz * 0.043
    + fine.yz * 0.034 * (1.0 - smoothstep(2.0, 9.0, distanceToEye));
  return normalize(vec3f(slope.x, 1.0, slope.y));
}

fn caustic(point: vec2f, time: f32) -> f32 {
  let warp = slopeNoise(point * 3.4 - vec2f(0.05, 0.66) * time);
  let crest = slopeNoise(point * 5.8 + warp.yz * 0.29 + time * vec2f(0.37, -0.93));
  let focus = abs(crest.x - 0.5) + abs(warp.x - 0.5) * 0.22;
  return 0.84 + 1.05 * exp(-18.0 * focus);
}

fn streamBed(point: vec3f, ray: vec3f, uv: vec2f, depth: f32, light: vec3f) -> vec3f {
  let crossing = streamRay(point, ray, 0.021, 1.44, 9);
  let coord = mix(uv, crossing.xy, 0.47 * crossing.z);
  let hit = worldAt(coord, streamDepth(coord));
  let valid = smoothstep(0.0, 0.018, point.y - hit.y);
  let direct = textureSampleLevel(behindMap, smooth_, uv, 0.0).rgb;
  let bent = textureSampleLevel(behindMap, smooth_, coord, 0.25).rgb;

  let path = mix(depth, point.y - hit.y, valid) / max(0.25, -ray.y);
  let transmission = exp(-vec3f(2.7, 1.31, 0.97) * path);
  let sediment = light * vec3f(0.024, 0.18, 0.19);
  let focus = mix(1.0, caustic(hit.xz, frame.eye.w), valid * smoothstep(0.0, 0.09, path));
  return mix(sediment, mix(direct, bent, valid) * focus, transmission);
}

fn glints(point: vec3f, normal: vec3f, eye: vec3f, reflected: vec3f, pixel: vec2f) -> vec3f {
  var water: Shade;
  water.n = normal;
  water.v = eye;
  water.nv = saturate1(dot(eye, normal)) + 0.0001;
  water.r = reflected;
  water.a = 0.024;
  water.f0 = vec3f(0.0204);
  water.f90 = 1.0;
  water.energy = vec3f(1.0);
  var light = vec3f(0.0);
  if (frame.clusters.z > 0.0) {
    let cluster = clusterOf(pixel, viewDepth(point));
    let start = clusters[cluster * 2u];
    let count = clusters[cluster * 2u + 1u];
    for (var index = 0u; index < count; index++) {
      let lamp = lights[clusters[start + index]];
      light += shadeLamp(water, lamp, point, vec3f(0, 1, 0), true, pixel);
    }
  }
  return light;
}

fn custom(surface: ptr<function, Surface>, params: vec4f) {
  let point = (*surface).world;
  let eye = normalize(frame.eye.xyz - point);
  let uv = streamUV(point);
  let bottom = worldAt(uv, streamDepth(uv));
  let depth = max(0.0, point.y - bottom.y);
  let normal = current(point.xz, frame.eye.w, distance(point, frame.eye.xyz));
  let reflected = reflect(-eye, normal);
  let refracted = refract(-eye, normal, 1.0 / 1.333);

  let bank = streamRay(point, reflected, 0.042, 1.38, 24);
  let nearby = aroundAt(point, vec3f(0, 1, 0), eye, normal, reflected, 0.13, false);
  let through = streamBed(point, refracted, uv, depth, nearby.soft);
  let image = textureSampleLevel(behindMap, smooth_, bank.xy, 0.72).rgb;
  let reflection = mix(nearby.glossy, image, bank.z);

  let fresnel = 0.0204 + 0.9796 * pow(1.0 - saturate1(dot(normal, eye)), 5.0);
  let edge = smoothstep(0.0, 0.015, depth);
  let highlights = glints(point, normal, eye, reflected, uv * frame.size.xy);
  (*surface).color = mix(through, reflection, fresnel * edge) + highlights * edge;
}
