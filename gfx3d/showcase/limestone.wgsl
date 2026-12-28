fn custom(surface: ptr<function, Surface>, params: vec4f) {
  let point = (*surface).world;
  let face = (*surface).smoothNormal;
  let pool = fbm(point * vec3f(3.4, 1.2, 3.4), 5);
  let fleck = fbm(point * 94.0, 4);
  let pits = smoothstep(0.62, 0.85, fleck + 0.1 * pool);
  let uv = point.xy + point.z * vec2f(0.46, -0.71);
  let grain = slopeNoise(uv * 1721.0) + slopeNoise(uv * 442.0) * 0.57;
  let gradient = vec3f(grain.yz, dot(grain.yz, vec2f(0.46, -0.71)));
  let bone = mix(vec3f(0.51, 0.34, 0.21), vec3f(0.96, 0.84, 0.62), pool);
  let stone = mix(bone, (*surface).color, 0.41) * (0.64 + 0.57 * fleck);
  (*surface).color = stone * (1.0 - 0.54 * pits) * mix(0.63, 1.0, (*surface).occlusion);
  let near = 1.0 - smoothstep(0.25, 1.5, distance(point, frame.eye.xyz));
  let grit = fbm(point * 1693.0, 3);
  let wear = smoothstep(0.59, 0.77, grit * 0.62 + fleck * 0.38);
  (*surface).color *= mix(1.0, (0.42 + 1.15 * grit) * (1.0 - 0.58 * wear), near);
  (*surface).normal = normalize((*surface).normal + near * (gradient - face * dot(gradient, face)) * (0.21 + 0.28 * pits));
}
