fn sunlit(point: vec3f) -> f32 {
  let depth = viewDepth(point);
  var cascade = 0;
  while (cascade < 3 && depth > frame.splits[cascade]) { cascade++; }
  let shadow = (frame.cascades[cascade] * vec4f(point, 1.0)).xyz;
  let uv = shadow.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0)) || shadow.z <= 0.0) { return 0.0; }
  return textureSampleCompareLevel(sunMap, compare, uv, cascade, shadow.z);
}

fn custom(surface: ptr<function, Surface>, params: vec4f) {
  let eye = frame.eye.xyz;
  let time = frame.eye.w;
  let ray = normalize((*surface).world - eye);
  let clip = frame.viewProj * vec4f((*surface).world, 1.0);
  let pixel = (clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5) * frame.size.xy;
  let solid = textureLoad(depthMap, vec2i(pixel), 0);
  let limit = metres(solid) / -(frame.view * vec4f(ray, 0.0)).z;
  let center = normalize(vec3f(0.0, 106.0, -760.0) - eye);
  let distance = length(center - ray);
  let night = smoothstep(21.0, 33.0, time);
  let count = 32;
  let stride = min(425.0, limit) / f32(count);
  let jitter = noiseAt(pixel, frame.jitter.z);
  var dust = 0.0;
  var scatter = 0.0;
  for (var index = 0; index < count; index++) {
    let point = eye + ray * ((f32(index) + jitter) * stride);
    let shelf = abs(point.y - 106.0);
    let low = smoothstep(73.0, 154.0, shelf);
    let drift = point * vec3f(0.037, 0.077, 0.035) + vec3f(0.031, 0.001, 0.0) * time;
    let wave = valueNoise(drift) + 0.48 * valueNoise(drift * 2.28);
    let thickness = (0.00021 + low * 0.004 + 0.0018 * (1.0 - night)) * stride * wave * wave;
    dust += thickness;
    scatter += sunlit(point) * thickness * exp(-dust * 1.7);
  }
  let range = min(limit, 1000.0);
  let depth = mix(range * 0.0017 + dust, range * 0.00019 + 0.19 * dust + 0.68 * smoothstep(365.0, 790.0, range), night);
  let halo = exp(-3.3 * distance);
  let warm = vec3f(0.95, 0.51, 0.23);
  let cool = vec3f(0.038, 0.095, 0.14);
  let color = mix(vec3f(0.24, 0.22, 0.19), cool, night) + warm * halo * mix(0.64, 0.16, night);
  let alpha = (1.0 - exp(-depth)) * (1.0 - smoothstep(660.0, 755.0, -eye.z - ray.z * limit));
  let veil = mix(0.26, 0.012, night) * scatter * frame.sunColor.rgb * vec3f(1.0, 0.83, 0.63);
  (*surface).alpha = max(0.005, alpha);
  (*surface).color = color + veil / (*surface).alpha;
}
