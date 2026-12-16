// Final layer effects. Matrix rows act on straight channels. The optional
// shadow uses the offset blurred alpha and stays behind the layer content.
struct Params {
  row: array<vec4f,4>,
  bias: vec4f,
  shadow: vec4f,
  offset: vec2i,
  matrixEnabled: u32,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(2) var silhouette: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  var c = textureLoad(image,p,0);
  if params.matrixEnabled != 0u {
    let v = vec4f(c.rgb / max(c.a,0.000001), c.a);
    let s = clamp(vec4f(dot(params.row[0],v),dot(params.row[1],v),dot(params.row[2],v),
      dot(params.row[3],v)) + params.bias, vec4f(0.0), vec4f(1.0));
    c = vec4f(s.rgb * s.a,s.a);
  }
  let q = p - params.offset;
  if params.shadow.a > 0.0 && all(q >= vec2i(0)) && all(q < vec2i(textureDimensions(image))) {
    let a = textureLoad(silhouette,q,0).a * params.shadow.a * (1.0-c.a);
    c += vec4f(params.shadow.rgb*a,a);
  }
  return c;
}
