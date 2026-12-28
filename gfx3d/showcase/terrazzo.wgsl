fn custom(surface: ptr<function, Surface>, params: vec4f) {
  let point = (*surface).world;
  let cut = point.xz / 1.18;
  let tiles = floor(cut);
  let seed = hash12(tiles);
  let offset = abs(fract(cut) - 0.5);
  let seam = 0.5 - max(offset.x, offset.y);
  let trim = abs(abs(point.z - 2.83) - 1.9);
  let field = point * vec3f(0.79, 0.0, 1.62) + vec3f(seed * 12.3, 6.7, 0.0);
  let cloud = fbm(field, 6);
  let veins = abs(fbm(field * 2.7 + 2.85 * cloud, 6) - 0.46);
  let pale = vec3f(0.32, 0.29, 0.25) * (0.9 + 0.15 * seed);
  let dark = vec3f(0.06, 0.096, 0.097);
  let inlay = trim < 0.084 || abs(trim - 0.142) < 0.012 || offset.x + offset.y > 0.903;
  let marble = select(pale, dark, inlay) * (cloud + 0.43 - 0.21 * exp(-veins * 105.0));
  (*surface).color = marble * (0.28 + 0.72 * smoothstep(0.001, 0.005, seam));
  (*surface).rough = 0.089 + 0.11 * cloud + 0.35 * exp(-333.0 * seam);
}
