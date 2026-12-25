// Full-screen passes. Every pass has the same bindings and uses what it needs.
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> knobs: array<vec4f, 8>;
@group(0) @binding(2) var smooth_: sampler;
@group(0) @binding(3) var mapA: texture_2d<f32>;
@group(0) @binding(4) var mapB: texture_2d<f32>;
@group(0) @binding(5) var mapC: texture_2d<f32>;
@group(0) @binding(6) var mapD: texture_2d<f32>;
@group(0) @binding(7) var depthMap: texture_depth_2d;

fn depthAt(uv: vec2f) -> f32 {
  let size = vec2f(textureDimensions(depthMap));
  return textureLoad(depthMap, vec2i(clamp(uv * size, vec2f(0.0), size - 1.0)), 0);
}
fn viewAt(uv: vec2f, d: f32) -> vec3f {
  let ndc = uv * vec2f(2, -2) + vec2f(-1, 1);
  if (frame.clusters.w > 0.5) {
    return vec3f((ndc.x - frame.proj[3][0]) / frame.proj[0][0], (ndc.y - frame.proj[3][1]) / frame.proj[1][1], (d - frame.proj[3][2]) / frame.proj[2][2]);
  }
  let z = metres(d);
  return vec3f((ndc.x + frame.proj[2][0]) * z / frame.proj[0][0], (ndc.y + frame.proj[2][1]) * z / frame.proj[1][1], -z);
}

// Sky behind everything.
@vertex fn farScreen(@builtin(vertex_index) i: u32) -> Screen {
  var s = corner(i);
  s.position.z = 0.0;
  return s;
}
@fragment fn skyMain(in: Screen) -> @location(0) vec4f {
  let a = worldAt(in.uv, 1.0);
  let b = worldAt(in.uv, 0.0001);
  let d = normalize(b - a);
  let kind = frame.skyKey.w;
  if (kind > 2.5) {
    let t = turned(d, frame.skyRim.w);
    let uv = vec2f(atan2(t.x, -t.z) / (2.0 * PI) + 0.5, acos(clamp(t.y, -1.0, 1.0)) / PI);
    return vec4f(min(textureSampleLevel(mapA, smooth_, uv, 0.0).rgb * frame.skyGround.w, vec3f(200.0)), 1.0);
  }
  var c = skyLight(d, false);
  if (kind < 1.5) {
    let mu = dot(d, frame.sunDir.xyz);
    let edge = cos(frame.sunDir.w);
    let disc = smoothstep(edge - (1.0 - edge) * 0.35, edge + (1.0 - edge) * 0.1, mu);
    let open = pow(1.0 - saturate1(frame.skyTop.w), 1.5);
    c += frame.sunColor.rgb * disc * 25.0 * smoothstep(-0.01, 0.01, d.y) * open;
  }
  if (kind < 0.5 && d.y < 0.0) {
    let far = skyLight(normalize(vec3f(d.x, 0.004, d.z)), false);
    c = mix(far, groundLight(skyLight(vec3f(0, 1, 0), false)) * 0.6 + far * 0.4, smoothstep(0.0, -0.12, d.y));
  }
  return vec4f(c, 1.0);
}

// How open the surroundings are (alpha), and light that nearby surfaces send back.
@fragment fn openness(in: Screen) -> @location(0) vec4f {
  // knobs[0].z is 2 when only every second pixel of every second line gets an answer.
  let pixel = vec2i(in.position.xy) * i32(knobs[0].z);
  let uv0 = (vec2f(pixel) + 0.5) * frame.size.zw;
  let d = textureLoad(depthMap, pixel, 0);
  if (d <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let p = viewAt(uv0, d);
  let v = select(normalize(-p), vec3f(0, 0, 1), frame.clusters.w > 0.5);
  let n = normalize((frame.view * vec4f(textureLoad(mapA, pixel, 0).xyz, 0.0)).xyz);
  let noise = noiseAt(in.position.xy, frame.jitter.z);
  let noise2 = fract(noise * 7.31 + 0.37);
  let radius = 0.14 * select(-p.z * 2.0 / frame.proj[1][1], 2.0 / frame.proj[1][1], frame.clusters.w > 0.5);
  let slices = knobs[0].x;
  var open = 0.0;
  var bounce = vec3f(0.0);
  for (var i = 0.0; i < slices; i += 1.0) {
    let phi = PI * (i + noise) / slices;
    let dir = vec2f(cos(phi), sin(phi));
    let dirV = vec3f(dir, 0.0);
    let ortho = dirV - v * dot(dirV, v);
    let axis = normalize(cross(ortho, v));
    let flat_ = n - axis * dot(n, axis);
    let len = max(length(flat_), 1e-4);
    let cosN = clamp(dot(flat_, v) / len, -1.0, 1.0);
    let turn = sign(dot(ortho, flat_)) * acos(cosN);
    var angles = vec2f(0.0);
    for (var side = 0; side < 2; side++) {
      let way = select(-1.0, 1.0, side == 1);
      let low = cos(turn + way * PI * 0.5);
      var h = low;
      for (var j = 0; j < 6; j++) {
        let s = pow((f32(j) + noise2) / 6.0, 1.6) * 0.14 + 0.0018;
        let uv = uv0 + vec2f(dir.x * frame.size.y * frame.size.z, -dir.y) * way * s;
        if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { break; }
        let q = depthAt(uv);
        if (q <= 0.0) { continue; }
        let to = viewAt(uv, q) - p;
        let dist = length(to);
        let c = mix(low, dot(to / max(dist, 1e-5), v), saturate1(2.0 - 2.0 * dist / (radius * 1.6)));
        if (c > h) {
          let share = (acos(clamp(h, -1.0, 1.0)) - acos(clamp(c, -1.0, 1.0))) / PI;
          h = c;
          if (knobs[0].y > 0.0) {
            let moved = textureLoad(mapC, vec2i(uv * frame.size.xy), 0).xy;
            let there = normalize((frame.view * vec4f(textureLoad(mapA, vec2i(uv * frame.size.xy), 0).xyz, 0.0)).xyz);
            bounce += min(textureSampleLevel(mapB, smooth_, uv - moved, 0.0).rgb, vec3f(8.0)) * share * saturate1(dot(n, to / dist)) * saturate1(0.2 - dot(there, to / dist));
          }
        }
      }
      let a = way * acos(clamp(h, -1.0, 1.0));
      let b = turn + clamp(a - turn, -PI * 0.5, PI * 0.5);
      angles[side] = 0.25 * (-cos(2.0 * b - turn) + cosN + 2.0 * b * sin(turn));
    }
    open += len * (angles.x + angles.y);
  }
  return vec4f(bounce / slices * 2.0, saturate1(open / slices));
}
@fragment fn calm(in: Screen) -> @location(0) vec4f {
  let at = vec2i(in.position.xy);
  let d = textureLoad(depthMap, at, 0);
  if (d <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let z = metres(d);
  let n = textureLoad(mapB, at, 0).xyz;
  var sum = vec4f(0.0);
  var total = 0.0;
  let last = vec2i(frame.size.xy) - 1;
  let part = i32(knobs[0].z);
  let home = (at + part / 2) / part;
  let most = last / part;
  // knobs[0].w leaves out pixels between the ones it takes, for a second round.
  let far = max(i32(knobs[0].w), 1);
  for (var y = -2; y < 4 - part; y++) {
    for (var x = -2; x < 4 - part; x++) {
      let q = clamp(home + vec2i(x, y) * far, vec2i(0), most);
      let e = metres(textureLoad(depthMap, q * part, 0));
      let m = textureLoad(mapB, q * part, 0).xyz;
      let w = exp(-abs(e - z) / (z * 0.02)) * pow(saturate1(dot(n, m)), 8.0) + 1e-5;
      sum += textureLoad(mapA, q, 0) * w;
      total += w;
    }
  }
  return sum / total;
}

// Mirror images of what is on screen. Alpha says how sure they are.
@fragment fn mirrors(in: Screen) -> @location(0) vec4f {
  let d = depthAt(in.uv);
  let nr = textureLoad(mapA, vec2i(in.position.xy), 0);
  let sure = 1.0 - smoothstep(0.35, 0.65, nr.w);
  if (d <= 0.0 || sure <= 0.0) { return vec4f(0.0); }
  let p = viewAt(in.uv, d);
  let v = select(normalize(p), vec3f(0, 0, -1), frame.clusters.w > 0.5);
  var n = normalize((frame.view * vec4f(nr.xyz, 0.0)).xyz);
  // Rough surfaces scatter their mirror rays. Time averages them.
  let turn = frame.jitter.z % 1024.0;
  let u = fract(vec2f(noiseAt(in.position.xy, 0.0), noiseAt(in.position.yx + 41.0, 0.0)) + turn * vec2f(0.75487766, 0.56984029));
  let a = nr.w * nr.w;
  let c = sqrt((1.0 - u.x * 0.8) / (1.0 + (a * a - 1.0) * u.x * 0.8));
  let s = sqrt(1.0 - c * c);
  n = basis(n) * vec3f(s * cos(u.y * 2.0 * PI), s * sin(u.y * 2.0 * PI), c);
  let r = reflect(v, n);
  let start = p + n * (-p.z) * 0.002;
  var reach = max(-p.z, 1.0) * 4.0;
  if (r.z > 0.0) { reach = min(reach, (-p.z - frame.jitter.w) / r.z * 0.95); }
  let start0 = frame.proj * vec4f(start, 1.0);
  let to = frame.proj * vec4f(start + r * reach, 1.0);
  let steps = knobs[0].x;
  let first = noiseAt(in.position.xy + 73.0, frame.jitter.z);
  var past = 0.0;
  var before = true;
  for (var i = 0.0; i < steps; i += 1.0) {
    let t = pow((i + 0.2 + first) / steps, 2.0);
    let q = mix(start0, to, t);
    let uv = q.xy / q.w * vec2f(0.5, -0.5) + 0.5;
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || t > 1.0) { break; }
    let e = depthAt(uv);
    let front = e <= 0.0 || metres(q.z / q.w) <= metres(e);
    if (before && !front) {
      // The ray went behind something. Find where, and check that it really touched it.
      var lo = past;
      var hi = t;
      for (var k = 0; k < 7; k++) {
        let mid = (lo + hi) * 0.5;
        let m = mix(start0, to, mid);
        let w = m.xy / m.w * vec2f(0.5, -0.5) + 0.5;
        if (metres(m.z / m.w) > metres(depthAt(w))) { hi = mid; } else { lo = mid; }
      }
      let m = mix(start0, to, hi);
      let hit = m.xy / m.w * vec2f(0.5, -0.5) + 0.5;
      let here = metres(m.z / m.w);
      let face = normalize((frame.view * vec4f(textureLoad(mapA, vec2i(hit * frame.size.xy), 0).xyz, 0.0)).xyz);
      if (here - metres(depthAt(hit)) < here * 0.02 && dot(face, r) < 0.1) {
        let moved = textureLoad(mapC, vec2i(hit * frame.size.xy), 0).xy;
        let edge = smoothstep(vec2f(0.0), vec2f(0.1), hit) * smoothstep(vec2f(1.0), vec2f(0.9), hit);
        let color = min(textureSampleLevel(mapB, smooth_, hit - moved, 0.0).rgb, vec3f(40.0));
        return vec4f(color, sure * edge.x * edge.y * smoothstep(1.0, 0.7, t));
      }
    }
    before = front;
    past = t;
  }
  return vec4f(0.0);
}

fn toYcc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn fromYcc(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn tame(c: vec3f) -> vec3f { return c / (1.0 + luma(c)); }
fn untame(c: vec3f) -> vec3f { return c / max(1.0 - luma(c), 1e-3); }
fn sharpHistory(uv: vec2f) -> vec3f {
  // Five taps of a Catmull-Rom filter keep moving pictures sharp.
  let p = uv * frame.whole.xy;
  let c = floor(p - 0.5) + 0.5;
  let f = p - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t0 = (c - 1.0) * frame.whole.zw;
  let t3 = (c + 2.0) * frame.whole.zw;
  let t12 = (c + w2 / w12) * frame.whole.zw;
  var s = textureSampleLevel(mapB, smooth_, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  s += textureSampleLevel(mapB, smooth_, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  s += textureSampleLevel(mapB, smooth_, vec2f(t12.x, t12.y), 0.0).rgb * w12.x * w12.y;
  s += textureSampleLevel(mapB, smooth_, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  s += textureSampleLevel(mapB, smooth_, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  let total = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(s / total, vec3f(0.0));
}
// Mixes this frame with the ones before it.
@fragment fn settle(in: Screen) -> @location(0) vec4f {
  let at = vec2i(in.position.xy);
  let last = vec2i(frame.size.xy) - 1;
  let now = textureLoad(mapA, at, 0).rgb;
  if (knobs[0].x >= 1.0) { return vec4f(now, 1.0); }
  if (knobs[0].y > 0.5) {
    // Nothing moves: a plain average of all frames so far.
    return vec4f(mix(textureLoad(mapB, at, 0).rgb, now, knobs[0].x), 1.0);
  }
  var near = -1.0;
  var best = at;
  var mean = vec3f(0.0);
  var square = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = clamp(at + vec2i(x, y), vec2i(0), last);
      let e = textureLoad(depthMap, q, 0);
      if (e > near) { near = e; best = q; }
      let c = toYcc(tame(textureLoad(mapA, q, 0).rgb));
      mean += c;
      square += c * c;
    }
  }
  mean /= 9.0;
  let spread = sqrt(max(square / 9.0 - mean * mean, vec3f(0.0))) * 1.25;
  var moved = textureLoad(mapC, best, 0).xy;
  if (near <= 0.0) {
    let w = worldAt(in.uv, 1e-6);
    let old = frame.prevViewProj * vec4f(w, 1.0);
    let cur = frame.steadyViewProj * vec4f(w, 1.0);
    moved = (cur.xy / cur.w - old.xy / old.w) * vec2f(0.5, -0.5);
  }
  let uv = in.uv - moved;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(now, 1.0); }
  let past = toYcc(tame(sharpHistory(uv)));
  let off = past - mean;
  let unit = abs(off / max(spread, vec3f(1e-4)));
  let most = max(unit.x, max(unit.y, unit.z));
  let kept = select(past, mean + off / most, most > 1.0);
  let speed = length(moved * frame.size.xy);
  let blend = max(knobs[0].x, mix(0.06, 0.18, saturate1(speed / 20.0)));
  return vec4f(untame(fromYcc(mix(kept, toYcc(tame(now)), blend))), 1.0);
}
// The same for a picture with more pixels than this frame has. Every frame looks at slightly other points, so
// a few of them together have the detail of the whole picture.
@fragment fn grow(in: Screen) -> @location(0) vec4f {
  // Where this pixel is in the shifted small picture.
  let shift = frame.jitter.xy * vec2f(0.5, -0.5);
  let p = (in.uv + shift) * frame.size.xy;
  let last = vec2i(frame.size.xy) - 1;
  let at = clamp(vec2i(floor(p)), vec2i(0), last);
  let more = frame.whole.xy * frame.size.zw;
  let rough = textureSampleLevel(mapA, smooth_, in.uv + shift, 0.0).rgb;
  if (knobs[0].x >= 1.0) { return vec4f(rough, 1.0); }
  var near = -1.0;
  var best = at;
  var mean = vec3f(0.0);
  var square = vec3f(0.0);
  var sum = vec3f(0.0);
  var total = 0.0;
  var closest = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = clamp(at + vec2i(x, y), vec2i(0), last);
      let e = textureLoad(depthMap, q, 0);
      if (e > near) { near = e; best = q; }
      let c = toYcc(tame(textureLoad(mapA, q, 0).rgb));
      mean += c;
      square += c * c;
      // Points near the middle of this pixel tell the most about it.
      let far = (vec2f(q) + 0.5 - p) * more;
      let w = exp(-2.3 * dot(far, far));
      sum += c * w;
      total += w;
      closest = max(closest, w);
    }
  }
  mean /= 9.0;
  let spread = sqrt(max(square / 9.0 - mean * mean, vec3f(0.0))) * 1.25;
  var moved = textureLoad(mapC, best, 0).xy;
  if (near <= 0.0) {
    let w = worldAt(in.uv, 1e-6);
    let old = frame.prevViewProj * vec4f(w, 1.0);
    let cur = frame.steadyViewProj * vec4f(w, 1.0);
    moved = (cur.xy / cur.w - old.xy / old.w) * vec2f(0.5, -0.5);
  }
  let uv = in.uv - moved;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(rough, 1.0); }
  let now = mix(toYcc(tame(rough)), sum / max(total, 1e-5), saturate1(closest * 4.0));
  let past = toYcc(tame(sharpHistory(uv)));
  let off = past - mean;
  let unit = abs(off / max(spread, vec3f(1e-4)));
  let most = max(unit.x, max(unit.y, unit.z));
  let kept = select(past, mean + off / most, most > 1.0);
  let speed = length(moved * frame.whole.xy);
  // A point far from this pixel says little, unless things move fast.
  let blend = max(knobs[0].x, mix(0.1 * closest + 0.005, 0.18, saturate1(speed / 20.0)));
  return vec4f(untame(fromYcc(mix(kept, now, blend))), 1.0);
}

@fragment fn copyMain(in: Screen) -> @location(0) vec4f { return textureSampleLevel(mapA, smooth_, in.uv, 0.0); }
@fragment fn shrink(in: Screen) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(mapA));
  var s = textureSampleLevel(mapA, smooth_, in.uv, 0.0) * 0.5;
  for (var i = 0; i < 4; i++) { s += textureSampleLevel(mapA, smooth_, in.uv + (vec2f(f32(i & 1), f32(i >> 1)) * 2.0 - 1.0) * t, 0.0) * 0.125; }
  return s;
}
@fragment fn glowDown(in: Screen) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(mapA));
  var s = vec3f(0.0);
  var total = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = min(textureSampleLevel(mapA, smooth_, in.uv + vec2f(f32(x), f32(y)) * t * 2.0, 0.0).rgb, vec3f(500.0));
      // The first step tames single bright pixels, which would flicker.
      let w = f32((2 - abs(x)) * (2 - abs(y))) * select(1.0, 1.0 / (1.0 + luma(c) * 0.25), knobs[0].x > 0.5);
      s += c * w;
      total += w;
    }
  }
  for (var i = 0; i < 4; i++) {
    let c = min(textureSampleLevel(mapA, smooth_, in.uv + (vec2f(f32(i & 1), f32(i >> 1)) * 2.0 - 1.0) * t, 0.0).rgb, vec3f(500.0));
    let w = 4.0 * select(1.0, 1.0 / (1.0 + luma(c) * 0.25), knobs[0].x > 0.5);
    s += c * w;
    total += w;
  }
  return vec4f(s / total, 1.0);
}
@fragment fn glowUp(in: Screen) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(mapA));
  var s = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) { s += textureSampleLevel(mapA, smooth_, in.uv + vec2f(f32(x), f32(y)) * t, 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y))); }
  }
  return vec4f(s / 16.0, knobs[0].x);
}

// Radius of the blur of a point out of focus, as a share of the picture height. Negative in front.
fn blurOf(z: f32) -> f32 {
  let focus = max(knobs[0].y, 0.05);
  return clamp(knobs[0].x * (z - focus) / max(z, 1e-3) / focus, -0.03, 0.03);
}
@fragment fn lens(in: Screen) -> @location(0) vec4f {
  let z = metres(depthAt(in.uv));
  let own = blurOf(z);
  let noise = noiseAt(in.position.xy, frame.jitter.z);
  var sum = textureSampleLevel(mapA, smooth_, in.uv, 0.0).rgb;
  var total = 1.0;
  for (var i = 0; i < 48; i++) {
    let o = vogel(f32(i), 48.0, noise) * 0.03;
    let uv = in.uv + o * vec2f(frame.size.y * frame.size.z, 1.0);
    let e = metres(depthAt(uv));
    var blur = abs(blurOf(e));
    // What lies behind a sharp thing must not smear over it.
    if (e > z) { blur = min(blur, abs(own)); }
    let w = smoothstep(length(o) - 0.0015, length(o) + 0.0015, blur) / max(blur * blur * 40000.0, 1.0) * max(own * own * 40000.0, 1.0);
    sum += min(textureSampleLevel(mapA, smooth_, uv, 0.0).rgb, vec3f(60.0)) * w;
    total += w;
  }
  return vec4f(sum / total, 1.0);
}
@fragment fn streak(in: Screen) -> @location(0) vec4f {
  let v = textureSampleLevel(mapC, smooth_, in.uv, 0.0).xy * knobs[0].x;
  let len = length(v * frame.whole.xy);
  let c = textureSampleLevel(mapA, smooth_, in.uv, 0.0).rgb;
  if (len < 0.75) { return vec4f(c, 1.0); }
  let w = v * min(1.0, 60.0 / len);
  let noise = noiseAt(in.position.xy, frame.jitter.z) - 0.5;
  var sum = vec3f(0.0);
  for (var i = 0; i < 12; i++) { sum += textureSampleLevel(mapA, smooth_, in.uv + w * ((f32(i) + 0.5 + noise) / 12.0 - 0.5), 0.0).rgb; }
  return vec4f(sum / 12.0, 1.0);
}

// Brightness of the picture, changing slowly like an eye.
@fragment fn measure(in: Screen) -> @location(0) vec4f {
  var sum = 0.0;
  for (var y = 0; y < 8; y++) {
    for (var x = 0; x < 8; x++) {
      let uv = (vec2f(f32(x), f32(y)) + 0.5) / 8.0;
      sum += log2(max(luma(textureSampleLevel(mapA, smooth_, uv, 0.0).rgb), 1e-4));
    }
  }
  let now = clamp(sum / 64.0, -9.0, 9.0);
  let old = textureLoad(mapB, vec2i(0), 0).x;
  return vec4f(mix(old, now, knobs[0].x), 0.0, 0.0, 1.0);
}

fn agx(c: vec3f) -> vec3f {
  let into = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let back = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  var x = clamp((log2(max(into * c, vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  let x2 = x * x;
  let x4 = x2 * x2;
  x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  // A little more punch than the plain curve, which looks flat.
  let l = luma(x);
  x = pow(max(x, vec3f(0.0)), vec3f(1.2));
  x = mix(vec3f(luma(x)), x, 1.35);
  return pow(max(back * x, vec3f(0.0)), vec3f(2.2));
}
fn aces(c: vec3f) -> vec3f {
  let a = mat3x3f(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c * 1.4;
  let b = (a * (a + 0.0245786) - 0.000090537) / (a * (0.983729 * a + 0.432951) + 0.238081);
  return clamp(mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * b, vec3f(0.0), vec3f(1.0));
}
fn neutral(c: vec3f) -> vec3f {
  let x = min(c.r, min(c.g, c.b));
  let o = select(0.04, x - 6.25 * x * x, x < 0.08);
  var d = c - o;
  let peak = max(d.r, max(d.g, d.b));
  if (peak < 0.76) { return d; }
  let k = 1.0 - 0.24 * 0.24 / (peak + 0.24 - 0.76);
  d *= k / peak;
  return mix(d, vec3f(k), 1.0 - 1.0 / (0.15 * (peak - k) + 1.0));
}
fn encode(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
// knobs: 0 exposure, bloom, tone, auto exposure. 1 contrast, saturation, warmth, vignette.
// 2 grain, aberration, sharpen. 3 shadow tint. 4 highlight tint.
@fragment fn finish(in: Screen) -> @location(0) vec4f {
  let mid = in.uv - 0.5;
  var c = textureSampleLevel(mapA, smooth_, in.uv, 0.0).rgb;
  if (knobs[2].y > 0.0) {
    let o = mid * dot(mid, mid) * 0.03 * knobs[2].y;
    c.r = textureSampleLevel(mapA, smooth_, in.uv - o, 0.0).r;
    c.b = textureSampleLevel(mapA, smooth_, in.uv + o, 0.0).b;
  }
  if (knobs[2].z > 0.0) {
    let t = frame.whole.zw;
    let a = tame(textureSampleLevel(mapA, smooth_, in.uv + vec2f(t.x, 0.0), 0.0).rgb);
    let b = tame(textureSampleLevel(mapA, smooth_, in.uv - vec2f(t.x, 0.0), 0.0).rgb);
    let d = tame(textureSampleLevel(mapA, smooth_, in.uv + vec2f(0.0, t.y), 0.0).rgb);
    let e = tame(textureSampleLevel(mapA, smooth_, in.uv - vec2f(0.0, t.y), 0.0).rgb);
    let me = tame(c);
    let lo = min(me, min(min(a, b), min(d, e)));
    let hi = max(me, max(max(a, b), max(d, e)));
    c = untame(clamp(me + (me * 4.0 - a - b - d - e) * 0.25 * knobs[2].z, lo, hi));
  }
  if (knobs[0].y > 0.0) { c = mix(c, textureSampleLevel(mapB, smooth_, in.uv, 0.0).rgb, knobs[0].y); }
  var gain = knobs[0].x;
  if (knobs[0].w > 0.0) { gain *= 0.18 / exp2(textureLoad(mapC, vec2i(0), 0).x); }
  c *= gain;
  let round = mid * vec2f(1.0, mix(1.0, frame.size.y * frame.size.z, 0.5));
  c *= 1.0 - knobs[1].w * smoothstep(0.15, 0.8, length(round)) * 1.6;
  c *= vec3f(1.0 + 0.25 * knobs[1].z, 1.0, 1.0 - 0.25 * knobs[1].z);
  let l = luma(c);
  c *= mix(knobs[3].rgb, knobs[4].rgb, smoothstep(0.02, 0.8, l));
  c = 0.18 * pow(max(c, vec3f(0.0)) / 0.18, vec3f(knobs[1].x));
  c = max(mix(vec3f(luma(c)), c, knobs[1].y), vec3f(0.0));
  if (knobs[0].z < 0.5) { c = agx(c); }
  else if (knobs[0].z < 1.5) { c = aces(c); }
  else if (knobs[0].z < 2.5) { c = neutral(c); }
  c = encode(clamp(c, vec3f(0.0), vec3f(1.0)));
  let noise = hash13(vec3f(in.position.xy, frame.jitter.z % 1024.0)) - 0.5;
  c += noise * (knobs[2].x * 0.12 * (1.0 - 0.6 * luma(c)) + 1.0 / 255.0);
  return vec4f(c, 1.0);
}
// Puts the view of Effects.pieces over the finished picture. knobs: strength, and the share of the width where it
// starts and ends. A pixel on the border gets a part of both.
@fragment fn showPieces(in: Screen) -> @location(0) vec4f {
  let border = knobs[0].yz * frame.whole.x;
  let covered = saturate1(min(in.position.x + 0.5, border.y) - max(in.position.x - 0.5, border.x)) * knobs[0].x;
  let noise = (hash13(vec3f(in.position.xy, frame.jitter.z % 1024.0)) - 0.5) / 255.0;
  return vec4f(encode(clamp(textureSampleLevel(mapA, smooth_, in.uv, 0.0).rgb, vec3f(0.0), vec3f(1.0))) + noise, 1.0) * covered;
}
