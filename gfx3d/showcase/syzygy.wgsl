fn filament(point: vec2f, clock: f32) -> f32 {
  let radius = length(point);
  let pole = point / max(0.01, radius);
  let curl = 0.22 * radius + 0.017 * clock;
  let swirl = pole * cos(curl) + vec2f(-pole.y, pole.x) * sin(curl);
  let tip = fbm(vec3f(swirl * 9.2, radius * 1.5 - clock * 0.068), 5);
  return fbm(vec3f(swirl * 42.0 + 1.9 * tip, radius * 3.4 - clock * 0.086), 5);
}

fn eclipse(point: vec2f, sky: vec3f, time: f32) -> vec3f {
  let radius = length(point);
  if (radius > 5.0) { return sky; }
  let edge = radius - 1.0;
  let rays = filament(point, time);
  let tongues = 0.65 + 1.9 * rays * rays;
  let glow = exp(-max(0.0, edge) * (4.8 - 4.0 * rays)) * tongues;
  let fringe = exp(-abs(edge) * 29.0) * tongues + exp(-abs(edge) * 130.0) * 5.0;
  let flash = exp(-length((point - vec2f(-0.95, 0.31)) * vec2f(19.0, 24.0)));
  let outside = sky + vec3f(2.95, 0.83, 0.17) * glow * (1.0 - smoothstep(3.7, 5.0, radius));
  let night = vec3f(0.003, 0.005, 0.014) + glow * vec3f(0.061, 0.012, 0.005) * exp(9.0 * min(0.0, edge));
  var result = mix(night, outside, smoothstep(-0.002, 0.008, edge));
  result += vec3f(1.0, 0.54, 0.16) * fringe * 6.0 + vec3f(1.0, 0.76, 0.51) * 65.0 * flash;
  let flare = exp(-abs(point.y - 0.31) * 98.0 - abs(point.x + 0.95) * 1.6);
  return result + flare * vec3f(3.7, 1.07, 0.39);
}

fn custom(surface: ptr<function, Surface>, params: vec4f) {
  let time = frame.eye.w;
  let night = smoothstep(21.0, 33.0, time);
  let point = ((*surface).world.xy - vec2f(0.0, 106.0)) / 97.0;
  let radius = length(point);
  let field = vec3f(point * vec2f(0.41, 0.74), 6.73 + time * 0.006);
  let drift = fbm(field, 6);
  let vapor = fbm(field * 2.15 + 1.72 * drift + vec3f(time * 0.009, 0.0, 1.83), 7);
  let grain = fbm(field * 17.0 + vapor * 7.1, 4);
  let spine = abs(point.y - 0.16 * point.x + 4.36 * (drift - 0.48));
  let veil = exp(-spine * 0.81) * clamp(1.7 * vapor + 0.56 * grain - 0.31, 0.0, 1.0);
  let rising = smoothstep(-1.2, 4.0, point.y + 1.4 * drift);
  let day = mix(vec3f(2.46, 1.23, 0.52), vec3f(0.055, 0.17, 0.34), rising);
  let horizon = mix(vec3f(0.19, 0.47, 0.55), vec3f(0.008, 0.021, 0.079), smoothstep(0.2, 4.8, spine));
  var color = mix(day, horizon, night);
  let light = exp(-0.39 * radius) * (0.26 + 0.94 * grain) + 0.12 * exp(-spine);
  let bank = smoothstep(0.24, 0.72, vapor + 0.24 * grain);
  color *= 1.0 - bank * 0.89;
  color += light * mix(vec3f(3.7, 2.01, 0.93), vec3f(0.42, 0.71, 1.2), night) * (1.0 - bank);
  color += pow(veil, 2.5) * mix(vec3f(4.4, 1.56, 0.52), vec3f(0.76, 0.28, 0.13), night);
  color *= mix(1.0, 0.32, night);
  let cell = point * 18.0;
  let seed = hash12(floor(cell));
  let star = length(fract(cell) - 0.22 - 0.56 * vec2f(seed, hash12(floor(cell) + 13.0)));
  color += night * exp(-62.0 * star * star) * pow(seed, 17.0) * 2.0;
  if (night > 0.0) { color = mix(color, eclipse(point, color, time), night); }
  (*surface).color = color;
}
