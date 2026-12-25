// What looks along rays: the points of the light field, and the pixels of the best pictures.
// Needs common.wgsl, field.wgsl, around.wgsl and rays.wgsl.
@group(1) @binding(0) var<storage, read> chosen: array<u32>;
@group(1) @binding(1) var<storage, read_write> looks: array<vec4f>;

@compute @workgroup_size(32) fn look(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) k: u32) {
  let rays = u32(field.knobs.z);
  let i = group.y * 32u + k;
  let index = chosen[8u + group.x];
  let here = placeOf(index);
  let cell = cellOf(here.level, here.slot);
  let start = (vec3f(cell) + shiftOf(fieldPoints[index].place)) * field.levels[here.level].spacing;
  seed = (index * 7919u + i) * 1664525u + u32(frame.jitter.z) * 1013904223u;
  let seen = lookAlong(start, fieldSpread(i, rays), 3.0, false, vec3f(0.0));
  // Small bright things would flicker.
  let l = luma(seen.light);
  looks[group.x * rays + i] = vec4f(seen.light * min(1.0, 40.0 / max(l, 1e-3)), seen.t);
}

// Every pixel looks around by itself. That finds the small shadows and colours between two points of the field.
@group(1) @binding(0) var depthMap: texture_depth_2d;
@group(1) @binding(1) var facingMap: texture_2d<f32>;
@group(1) @binding(2) var foundMap: texture_2d<f32>;
@group(1) @binding(3) var result: texture_storage_2d<rgba16float, write>;

fn startAt(p: vec3f, n: vec3f, v: vec3f) -> vec3f {
  let far = distance(p, frame.eye.xyz);
  return p + (n + v * 0.5) * (far * 0.0015 + 0.0005);
}
fn towardsEye(p: vec3f) -> vec3f {
  if (frame.clusters.w > 0.5) { return vec3f(frame.view[0].z, frame.view[1].z, frame.view[2].z); }
  return normalize(frame.eye.xyz - p);
}
fn tamed(c: vec3f, most: f32) -> vec3f { return c * min(1.0, most / max(luma(c), 1e-3)); }
@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2i(id.xy);
  if (any(vec2f(id.xy) >= frame.size.xy)) { return; }
  let d = textureLoad(depthMap, at, 0);
  if (d <= 0.0) {
    textureStore(result, at, vec4f(0.0, 0.0, 0.0, 1.0));
    return;
  }
  let p = worldAt((vec2f(id.xy) + 0.5) * frame.size.zw, d);
  let n = normalize(textureLoad(facingMap, at, 0).xyz);
  let v = towardsEye(p);
  let start = startAt(p, n, v);
  let b = basis(n);
  seed = (id.x * 1973u + id.y * 9277u) * 26699u + u32(frame.jitter.z) * 1013904223u;
  let rays = u32(field.hi.w);
  let near = max(field.levels[0].spacing, 0.01);
  // Neighbours share what they find, so they had better look in different ways.
  let off = hash33(vec3f(vec2f(id.xy), 7.0)).xy;
  var sum = vec3f(0.0);
  var open = 0.0;
  for (var i = 0u; i < rays; i++) {
    let k = f32((u32(frame.jitter.z) * rays + i) % 4096u);
    let u = fract(off + k * vec2f(0.75487766, 0.56984029));
    let r = sqrt(u.x);
    let dir = b * vec3f(r * cos(u.y * 2.0 * PI), r * sin(u.y * 2.0 * PI), sqrt(1.0 - u.x));
    let seen = lookAlong(start, dir, 3.0, false, v + n * 0.25);
    sum += tamed(seen.light, 40.0);
    open += saturate1(abs(seen.t) / near);
  }
  textureStore(result, at, vec4f(sum, open) / f32(rays));
}
// Mirror images of what is not on screen.
@compute @workgroup_size(8, 8) fn reflect_(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2i(id.xy);
  if (any(vec2f(id.xy) >= frame.size.xy)) { return; }
  let d = textureLoad(depthMap, at, 0);
  let nr = textureLoad(facingMap, at, 0);
  let known = textureLoad(foundMap, at, 0);
  let sure = 1.0 - smoothstep(0.35, 0.65, nr.w);
  if (d <= 0.0 || sure <= 0.0 || known.a >= sure * 0.999) {
    textureStore(result, at, known);
    return;
  }
  let p = worldAt((vec2f(id.xy) + 0.5) * frame.size.zw, d);
  let n = normalize(nr.xyz);
  let v = towardsEye(p);
  let u = fract(vec2f(noiseAt(vec2f(id.xy), 0.0), noiseAt(vec2f(id.yx) + 41.0, 0.0)) + (frame.jitter.z % 1024.0) * vec2f(0.75487766, 0.56984029));
  let a = nr.w * nr.w;
  let c = sqrt((1.0 - u.x * 0.8) / (1.0 + (a * a - 1.0) * u.x * 0.8));
  let s = sqrt(1.0 - c * c);
  let r = reflect(-v, basis(n) * vec3f(s * cos(u.y * 2.0 * PI), s * sin(u.y * 2.0 * PI), c));
  if (dot(r, n) <= 0.0) {
    textureStore(result, at, known);
    return;
  }
  seed = (id.x * 1973u + id.y * 9277u) * 26699u + u32(frame.jitter.z) * 1013904223u;
  let seen = lookAlong(startAt(p, n, v), r, nr.w * 4.0, true, v + n * 0.25);
  textureStore(result, at, vec4f(mix(tamed(seen.light, 40.0), known.rgb, known.a / sure), sure));
}
