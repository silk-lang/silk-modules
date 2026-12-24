// Lines a few pixels wide, drawn over the solid scene.
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> ends: array<vec4f>;
struct Stroke { @builtin(position) position: vec4f, @location(0) color: vec4f }
@vertex fn lineVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Stroke {
  let a = ends[i * 2u];
  let b = ends[i * 2u + 1u];
  var p = frame.viewProj * vec4f(a.xyz, 1.0);
  var q = frame.viewProj * vec4f(b.xyz, 1.0);
  let near = frame.jitter.w;
  if (p.w < near) { p = mix(p, q, (near - p.w) / (q.w - p.w)); }
  if (q.w < near) { q = mix(q, p, (near - q.w) / (p.w - q.w)); }
  let way = normalize((q.xy / q.w - p.xy / p.w) * frame.size.xy + vec2f(1e-5, 0.0));
  let side = vec2f(-way.y, way.x) * select(-1.0, 1.0, (v & 1u) == 1u) * b.w * frame.whole.zw;
  var at = select(p, q, v >= 2u);
  at = vec4f(at.xy + side * at.w, at.z + at.w * 1e-5, at.w);
  let c = unpack4x8unorm(bitcast<u32>(a.w));
  return Stroke(at, vec4f(pow(c.rgb, vec3f(2.2)) * c.a, c.a));
}
@fragment fn lineFragment(in: Stroke) -> @location(0) vec4f { return in.color; }
