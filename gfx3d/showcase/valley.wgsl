fn custom(surface: ptr<function, Surface>, params: vec4f) {
  let photo = (*surface).color;
  let height = (*surface).world.y;
  let haze = smoothstep(-14.0, 20.0, height);
  let light = mix(photo, vec3f(luma(photo)), 0.54);
  let land = light * vec3f(1.15, 1.12, 0.88) + vec3f(0.014, 0.05, 0.06);
  let mist = mix(vec3f(0.14, 0.19, 0.23), vec3f(2.32, 1.72, 0.97), haze);
  let sky = mix(vec3f(3.4, 2.92, 2.22), vec3f(0.64, 1.22, 1.86), smoothstep(9.0, 34.0, height));
  (*surface).color = mix(land + mist * haze * 0.47, sky, smoothstep(13.0, 22.0, height));
}
