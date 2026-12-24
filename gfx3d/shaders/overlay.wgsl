// Flat rectangles over the finished picture, in pixels from the top left. Colours mix as on a web page.
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> quads: array<array<vec4f, 3>>;
@group(1) @binding(0) var picture: texture_2d<f32>;
struct Flat {
  @builtin(position) position: vec4f,
  @location(0) at: vec2f,
  @location(1) @interpolate(flat) index: u32,
}
@vertex fn overlayVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Flat {
  let box = quads[i][0];
  // One pixel more on every side, for soft edges between pixels.
  let at = select(vec2f(-1.0), box.zw + 1.0, vec2<bool>((v & 1u) == 1u, v >= 2u));
  let clip = (box.xy + at) * frame.whole.zw * 2.0 - 1.0;
  return Flat(vec4f(clip.x, -clip.y, 0.0, 1.0), at, i);
}
fn texel(p: vec2i, low: vec2i, high: vec2i, level: i32) -> vec4f {
  let c = textureLoad(picture, clamp(p, low, high), level);
  return vec4f(c.rgb * c.a, c.a);
}
@fragment fn overlayFragment(in: Flat) -> @location(0) vec4f {
  let box = quads[in.index][0];
  let cut = quads[in.index][1];
  let look = quads[in.index][2];
  let half = box.zw * 0.5;
  let radius = min(look.y, min(half.x, half.y));
  let d = abs(in.at - half) - half + radius;
  let cover = clamp(0.5 - (length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - radius), 0.0, 1.0);
  // Colours are multiplied by alpha before they are mixed, so clear pixels leave no dark rims. Pixels
  // outside of the part that was asked for never show.
  let full = vec2f(textureDimensions(picture));
  let grow = abs(cut.zw - cut.xy) * full / max(box.zw, vec2f(1e-3));
  let level = i32(clamp(log2(max(max(grow.x, grow.y), 1.0)) + 0.5, 0.0, f32(textureNumLevels(picture) - 1u)));
  let size = vec2f(textureDimensions(picture, level));
  let a = min(cut.xy, cut.zw) * size;
  let b = max(cut.xy, cut.zw) * size;
  let low = vec2i(floor(a + 0.001));
  let high = max(vec2i(ceil(b - 0.001)) - 1, low);
  let p = mix(cut.xy, cut.zw, in.at / box.zw) * size - 0.5;
  // Exact at the size of the image, where rounding would blur by a hair.
  let near = round(p);
  let q = select(p, near, abs(p - near) < vec2f(0.002));
  let k = vec2i(floor(q));
  let f = q - floor(q);
  let c = mix(mix(texel(k, low, high, level), texel(k + vec2i(1, 0), low, high, level), f.x),
    mix(texel(k + vec2i(0, 1), low, high, level), texel(k + vec2i(1, 1), low, high, level), f.x), f.y);
  let tint = unpack4x8unorm(bitcast<u32>(look.x)).abgr;
  return c * vec4f(tint.rgb * tint.a, tint.a) * cover;
}
