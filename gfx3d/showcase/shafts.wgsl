const passCenter = vec3f(0.0, 3.0, -9.0);
const passRadius = vec3f(5.0, 3.0, 11.0);

fn sunInPass(point: vec3f) -> f32 {
  let depth = viewDepth(point);
  var cascade = 0;
  while (cascade < 3 && depth > frame.splits[cascade]) { cascade++; }
  let shadow = (frame.cascades[cascade] * vec4f(point, 1.0)).xyz;
  let uv = shadow.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0)) || shadow.z <= 0.0) { return 0.0; }
  return textureSampleCompareLevel(sunMap, compare, uv, cascade, shadow.z);
}

fn dustInPass(point: vec3f) -> f32 {
  let edges = abs(point - passCenter);
  let fade = 1.0 - smoothstep(vec3f(2.3, 1.7, 7.0), passRadius, edges);
  let drift = point - frame.wind.xyz * frame.eye.w * 0.09;
  let swirls = valueNoise(drift * vec3f(0.62, 1.05, 0.71));
  let veils = valueNoise(drift * 2.4 + swirls + vec3f(0.0, frame.eye.w * 0.24, 0.0));
  return fade.x * fade.y * fade.z * (0.12 + swirls * swirls * 1.5 + veils * 0.46);
}

fn custom(surface: ptr<function, Surface>, params: vec4f) {
  let eye = frame.eye.xyz;
  let ray = normalize((*surface).world - eye);
  let direction = select(ray, vec3f(1e-7), abs(ray) < vec3f(1e-7));
  let entry = (passCenter - passRadius - eye) / direction;
  let exit = (passCenter + passRadius - eye) / direction;
  let near = min(entry, exit);
  let far = max(entry, exit);
  let start = max(0.0, max(near.x, max(near.y, near.z)));
  let end = min(far.x, min(far.y, far.z));
  (*surface).color = vec3f(0.0);
  if (start >= end) { return; }

  let clip = frame.viewProj * vec4f((*surface).world, 1.0);
  let uv = clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5;
  let pixel = uv * frame.size.xy;
  let solid = textureLoad(depthMap, vec2i(pixel), 0);
  let limit = min(end, metres(solid) / -(frame.view * vec4f(ray, 0.0)).z);
  if (start >= limit) { return; }

  let count = clamp(ceil((limit - start) * 4.0), 6.0, 48.0);
  let stride = (limit - start) / count;
  let jitter = noiseAt(pixel, frame.jitter.z);
  var scattered = 0.0;
  for (var sample = 0; sample < i32(count); sample++) {
    let point = eye + ray * (start + (f32(sample) + jitter) * stride);
    let lit = sunInPass(point);
    if (lit > 0.0) { scattered += lit * dustInPass(point); }
  }
  let phase = 0.75 + 0.6 * dot(ray, frame.sunDir.xyz);
  (*surface).color = frame.sunColor.rgb * vec3f(1.0, 0.84, 0.67) * scattered * stride * phase * params.x;
}
