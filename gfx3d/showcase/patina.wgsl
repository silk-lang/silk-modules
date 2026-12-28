fn custom(s: ptr<function, Surface>, params: vec4f) {
  let p = (*s).world;
  let face = (*s).smoothNormal;
  let stain = fbm(p * vec3f(1.85, 0.42, 1.85), 5);
  let pores = fbm(p * 8.5, 3);
  let hammer = slopeNoise((p.xy + vec2f(0.45, -0.83) * p.z) * 23.0);
  let cavity = 1.0 - (*s).occlusion;

  let worn = smoothstep(0.32, 0.66, 0.54 * stain + 0.46 * pores - 0.35 * cavity);
  let pits = 1.0 - smoothstep(0.08, 0.25, hammer.x * 0.7 + pores * 0.3);
  let dust = smoothstep(0.47, 0.96, face.y + pores * 0.24);
  let grain = vec3f(hammer.yz, dot(hammer.yz, vec2f(0.45, -0.83)));
  let gradient = grain - face * dot(grain, face);

  let bronze = mix(vec3f(0.058, 0.092, 0.085), vec3f(0.92, 0.65, 0.36), worn);
  let marble = mix((*s).color, vec3f(luma((*s).color)), 0.86);
  let stone = marble * mix(vec3f(0.53, 0.63, 0.64), vec3f(1.26, 1.14, 0.97), worn);
  let polish = smoothstep(0.62, 0.79, stain * 0.55 + pores * 0.45);
  let alloy = mix(polish * 0.7, 0.63 + 0.34 * worn, params.x);
  let finish = mix(stone, bronze, alloy);

  (*s).color = mix(finish, vec3f(0.38, 0.29, 0.2), dust * 0.33) * (1.0 - 0.64 * pits);
  (*s).metal = alloy * (1.0 - dust * 0.52);
  (*s).rough = mix(0.68, 0.2, alloy) + 0.12 * pits;
  (*s).normal = normalize((*s).normal + gradient * (0.078 + 0.16 * pits));
  let clock = frame.eye.w + params.z;
  if (params.y > 0.0 && clock > 21.35) {
    let offset = p - vec3f(-2.74, 51.63, 10.04);
    let radius = length(offset) + 0.018 * (hammer.x - 0.5);
    let phase = smoothstep(21.35, 23.55, clock);
    let angle = atan2(offset.y, offset.x);
    let streak = pow(abs(cos(72.0 * angle + 0.6 * stain)), 10.0);
    let sparks = streak * smoothstep(0.36, 0.38, radius) * (1.0 - smoothstep(0.39, 0.5, radius));
    let orbit = exp(-125.0 * abs(radius - 0.335)) + 0.34 * exp(-170.0 * abs(radius - 0.362));
    let rays = smoothstep(0.11, 0.19, radius) * (1.0 - smoothstep(0.25, 0.34, radius));
    let fire = (0.08 + streak + 0.27 * pores) * rays + sparks + 2.8 * orbit;
    let sweep = smoothstep(0.0, 0.25, phase - 0.65 * abs(angle) / 3.14159);
    (*s).color *= mix(1.0, 0.04 + 0.96 * smoothstep(0.1, 0.36, radius), phase);
    (*s).glow += vec3f(1.0, 0.25, 0.032) * (fire * sweep * 5.0 + phase * exp(-6.0 * abs(radius - 0.33)) * 0.65);
    if (params.z > 0.0 && radius < 0.75) {
      let line = fbm(vec3f(offset.xy * 11.0, 2.0), 5);
      let veins = abs(line - 0.49 + 0.036 * sin(angle * 14.0 + radius * 15.0));
      let heart = exp(-60.0 * abs(radius - 0.115)) + exp(-155.0 * abs(radius - 0.27));
      let filigree = exp(-210.0 * veins) * exp(-9.0 * abs(radius - 0.26));
      (*s).glow += vec3f(1.0, 0.5, 0.16) * (heart + filigree) * phase * 2.2;
    }
  }
}
