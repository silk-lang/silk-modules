// Sunlight that passes translucent things and arrives in their colour. Seen from the sun, thinMap holds the three nearest
// translucent layers of every texel and the last one: their depths, and what passes the first, the first two, and all.
// thin.silk draws it: the first layer, then the second with what is behind the first, then all others multiplied, and
// packs it into one texture. So the first three layers get exactly what the ones before them let through.
@group(2) @binding(19) var layerBefore: texture_depth_2d;

// What the light of the sun needs to know of a material. Its threads and dents are much finer than a texel.
fn plainSurface(in: Point, front: bool) -> Surface {
  let m = materials[objects[in.id].material];
  var s: Surface;
  s.smoothNormal = normalize(in.normal) * select(-1.0, 1.0, front || (m.bits & 16u) == 0u);
  s.normal = s.smoothNormal;
  s.world = in.world;
  // Things without UVs get the picture from the side they face most.
  let p = in.world * m.uv.xyx + m.uv.zwz;
  let a = abs(s.normal);
  let side = select(select(p.xy, p.xz, a.y >= a.z), p.zy, a.x >= max(a.y, a.z));
  let t = textureSample(colorMap, tiled, select(in.uv * m.uv.xy + m.uv.zw, side, (m.bits & 64u) != 0u));
  let c = m.color * in.color * t;
  s.color = c.rgb;
  s.alpha = c.a;
  s.metal = saturate1(m.metal);
  s.transmit = m.transmit;
  // Velvet has only threads that stand up.
  s.weave = vec4f(0.0, 0.0, 0.0, select(select(1.0 - m.cloth.y, m.cloth.y, front), 1.0, m.cloth.y > 1.0));
  return s;
}
// The colour that passes, as a square root because 8 bits are few. Alpha is the share that goes straight through holes.
fn passing(in: Point, front: bool) -> vec4f {
  let m = materials[objects[in.id].material];
  // The light leaves from the other side, and has the colour of the threads there.
  var s = plainSurface(in, !front);
  //CUSTOM s = surfaceAt(in, !front);
  let nl = saturate1(abs(dot(s.normal, frame.sunDir.xyz)));
  // Bounced light carries its part of what the cloth spreads, see sunPasses().
  let soft = 1.0 - (1.0 - THIN_BEAM) * eyeView.eye.w;
  var color = s.color;
  if (m.cloth.x > 0.0) { color *= mix(m.weft.rgb, m.warp.rgb, s.weave.w) * (1.0 + s.weave.x); }
  else { color *= (1.0 - s.metal) * (1.0 - s.transmit) * 0.96; }
  var holes = 0.0;
  if (m.mode == 1u) {
    if (m.cloth.w > 0.0) { holes = 1.0 - s.alpha * (1.0 - pow(m.cloth.w, 1.0 / max(abs(dot(s.smoothNormal, frame.sunDir.xyz)), 0.12))); }
    else if (s.alpha < m.cutoff) { discard; }
  }
  return sqrt(vec4f(holes + (1.0 - holes) * sunPasses(max(color, vec3f(0.0)), m.thin, m.cloth.x > 0.0, nl, soft), holes));
}
@fragment fn thinFirst(in: Point, @builtin(front_facing) front: bool) -> @location(0) vec4f { return passing(in, front); }
@fragment fn thinSecond(in: Point, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  if (in.position.z >= textureLoad(layerBefore, vec2i(in.position.xy), 0)) { discard; }
  return passing(in, front);
}
// The depth test leaves only what is behind the second layer. Colours are multiplied, and of alpha the largest wins:
// the way to the nearest of them, below 0, and to the last one.
struct Layers { @location(0) color: vec4f, @location(1) holes: vec4f }
@fragment fn thinOthers(in: Point, @builtin(front_facing) front: bool) -> Layers {
  let way = textureLoad(layerBefore, vec2i(in.position.xy), 0) - in.position.z;
  let c = passing(in, front);
  return Layers(vec4f(c.rgb, -way), vec4f(vec3f(c.a), way));
}

@group(0) @binding(0) var firstDepth: texture_depth_2d;
@group(0) @binding(1) var secondDepth: texture_depth_2d;
@group(0) @binding(2) var firstColor: texture_2d<f32>;
@group(0) @binding(3) var secondColor: texture_2d<f32>;
@group(0) @binding(4) var otherColor: texture_2d<f32>;
@group(0) @binding(5) var otherHoles: texture_2d<f32>;
// Noise in place of rounding, so that the few bits are right on average.
fn fewBits(c: vec4f, noise: f32) -> vec4u { return vec4u(min(c * vec4f(31.0, 63.0, 31.0, 15.0) + noise, vec4f(31.0, 63.0, 31.0, 15.0))); }
fn bitsOf(c: vec4u) -> u32 { return c.x | (c.y << 5u) | (c.z << 11u); }
@fragment fn thinPack(in: Screen) -> @location(0) vec4u {
  let at = vec2i(in.position.xy);
  let top_ = u32(textureLoad(firstDepth, at, 0) * 1048575.0);
  if (top_ == 0u) { return vec4u(0u); }
  let second = textureLoad(secondDepth, at, 0);
  let others = textureLoad(otherColor, at, 0);
  let holes = textureLoad(otherHoles, at, 0);
  // A little too far, for the bits that get lost. A layer must never lie in its own shadow.
  var ways = vec3f(0.0);
  if (second > 0.0) {
    ways = vec3f(f32(top_) / 1048575.0 - second);
    if (others.a > -1.0) { ways += vec3f(0.0, -others.a, holes.a); } else { ways = vec3f(ways.x, 0.0, 0.0); }
    ways = max(ways * (THIN_STEP * 1.001), vec3f(0.0));
  }
  let noise = hash12(in.position.xy);
  let one = textureLoad(firstColor, at, 0);
  let two = one * textureLoad(secondColor, at, 0);
  let a = fewBits(one, noise);
  let b = fewBits(two, noise);
  let c = fewBits(two * vec4f(others.rgb, holes.r), noise);
  return vec4u(top_ | (a.w << 20u) | (b.w << 24u) | (c.w << 28u), pack2x16float(ways.xy),
    (pack2x16float(ways.zz) & 0xffffu) | (bitsOf(a) << 16u), bitsOf(b) | (bitsOf(c) << 16u));
}

// What is left of the sun behind translucent things. `open` is the share that nothing touched.
// The middle of the texel that thinAt() reads. With the depth the surface has there, silks that hang a finger's width
// apart stay two.
fn onTexel(uv: vec2f, size: f32) -> vec2f { return (floor(uv * size) + 0.5) / size; }
struct Through { light: vec3f, open: f32 }
// Holes and edges keep the sharp shadow of the sun. Light that cloth spreads arrives from a wide cone, so it is the
// softer the farther away the cloth is. `lit` is what sunShadow() found, in the same part of the shadow map. `own` tells that
// the surface is translucent, too, and must keep away from its own picture.
fn sunThrough(world: vec3f, normal: vec3f, depth: f32, pixel: vec2f, lit: f32, own: bool) -> Through {
  let free = Through(vec3f(1.0), 1.0);
  if (frame.sunColor.w < 1.5 || lit <= 0.0) { return free; }
  let sun = frame.sunDir.xyz;
  let nl = dot(normal, sun);
  var c = 0;
  while (c < 4 && depth > frame.splits[c]) { c++; }
  if (c > 3) { return free; }
  let noise = noiseAt(pixel, frame.jitter.z);
  let edge = depth / frame.splits[c];
  if (c < 3 && edge > 0.85 && (edge - 0.85) / 0.15 > noise) { c++; }
  let size = f32(textureDimensions(thinMap).x);
  let m = frame.cascades[c];
  let x = vec3f(m[0].x, m[1].x, m[2].x);
  let y = -vec3f(m[0].y, m[1].y, m[2].y);
  let range = 1.0 / length(vec3f(m[0].z, m[1].z, m[2].z));
  let wide = 2.0 / length(x);
  let texel = wide / size;
  let away = select(0.0, texel, own);
  let p = (m * vec4f(world + normal * away * 0.35, 1.0)).xyz;
  let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || p.z <= 0.0) { return free; }
  // The surface goes on beside the point. Without that, cloth in slanted light would shade itself.
  let slope = clamp(vec2f(dot(normal, normalize(x)), dot(normal, normalize(y))) / -max(nl, 0.1), vec2f(-6.0), vec2f(6.0));
  let slanted = 0.5 + 0.5 * (abs(slope.x) + abs(slope.y));
  let slack = away * 0.3 * slanted;
  let widest = 80.0 * frame.texels[c];
  var found = 0.0;
  var gap = 0.0;
  let near = clamp(frame.sunDir.w * 12.0, 1.5 * texel, 12.0 * texel);
  let far = max(near, min(0.5, widest));
  for (var i = 0; i < 10; i++) {
    // The first look goes straight up, or cloth that lies on something would be missed.
    let off = vogel(f32(i), 10.0, noise) * select(select(far, near, (i & 1) == 0), 0.0, i == 0);
    let q = onTexel(uv + off / wide, size);
    let t = thinAt(q, c, p.z + (dot(slope, (q - uv) * wide) + slack) / range);
    if (t.gap > 0.0 && t.gap * range > length(off) * 0.7) { found += 1.0; gap += t.gap; }
  }
  if (found < 0.5) { return free; }
  gap *= range / found;
  let sharp = clamp(gap * frame.sunDir.w, texel, 20.0 * texel);
  let soft = clamp(gap * 0.13, sharp, max(sharp, widest));
  var straight = vec2f(0.0);
  var spread = vec4f(0.0);
  let shift = noiseAt(pixel.yx + 57.0, frame.jitter.z) - 0.5;
  for (var i = 0; i < 8; i++) {
    let off = vogel(f32(i), 8.0, noise) * sharp;
    let q = onTexel(uv + off / wide, size);
    let z = p.z + (dot(slope, (q - uv) * wide) + slack) / range;
    // At the edge of an opaque shadow only the side counts that has light. Else a rod and the cloth on it would have a
    // bright line between their shadows.
    var open = 1.0;
    if (lit < 1.0) { open = textureSampleCompareLevel(sunMap, compare, q, c, z + frame.texels[c] * (1.0 + slanted) / range) + 0.001; }
    straight += vec2f(thinAt(q, c, z).straight, 1.0) * open;
  }
  for (var i = 0; i < 10; i++) {
    let off = vogel(f32(i) + shift, 10.0, noise + 0.37) * soft;
    let q = onTexel(uv + off / wide, size);
    let t = thinAt(q, c, p.z + (dot(slope, (q - uv) * wide) + slack) / range);
    // Cloth this close does not spread its light so far to the side.
    let sure = select(1.0, 0.001, t.gap > 0.0 && t.gap * range < length(off));
    spread += vec4f(t.all_ - t.straight, 1.0) * sure;
  }
  let direct = straight.x / straight.y;
  let light = direct + spread.rgb / spread.w;
  let fade = saturate1((depth / frame.splits.w - 0.9) * 10.0);
  return Through(mix(light, vec3f(1.0), fade), mix(direct, 1.0, fade));
}
