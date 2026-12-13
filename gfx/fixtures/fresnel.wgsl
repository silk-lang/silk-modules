struct SgUniforms {
  viewProj: mat4x4<f32>,
  model: mat4x4<f32>,
  normalMatrix: mat4x4<f32>,
  cameraAndTime: vec4<f32>,
  lightDirAndInt: vec4<f32>,
}
@group(0) @binding(0) var<uniform> sg: SgUniforms;
struct VsIn {
  @location(0) pos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) tangent: vec4<f32>,
}
struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) uv: vec2<f32>,
}
@vertex
fn vs_main(input: VsIn) -> VsOut {
  var out: VsOut;
  let wp = sg.model * vec4<f32>(input.pos, 1.0);
  out.clipPos = sg.viewProj * wp;
  out.worldPos = wp.xyz;
  out.worldNormal = normalize((sg.normalMatrix * vec4<f32>(input.normal, 0.0)).xyz);
  out.uv = input.uv;
  return out;
}
@fragment
fn fs_main(input: VsOut) -> @location(0) vec4<f32> {
  let sg_n = normalize(input.worldNormal);
  let sg_v = normalize(sg.cameraAndTime.xyz - input.worldPos);
  let sg_time = sg.cameraAndTime.w;
  let n_0: vec2<f32> = input.uv;
  let n_1: f32 = n_0.x;
  let n_2: f32 = n_0.y;
  let n_3: vec3<f32> = sg_n;
  let n_4: vec3<f32> = sg_v;
  let n_5: f32 = 2.5000;
  let n_6: f32 = pow(clamp(1.0 - max(dot(n_3, n_4), 0.0), 0.0, 1.0), max(n_5, 0.01));
  let n_7: vec3<f32> = vec3<f32>(0.4500, 0.1400, 0.7200);
  let n_8: vec3<f32> = vec3<f32>(0.1500, 0.9200, 0.8800);
  let n_9: vec3<f32> = vec3<f32>(n_1, n_2, n_5);
  let n_10: f32 = 0.2500;
  let n_11: vec3<f32> = (n_9 * n_10);
  let n_12: vec3<f32> = (n_7 + n_11);
  let n_13: vec3<f32> = (n_8 * n_6);
  let n_14: f32 = 0.2500;
  let n_15: f32 = 0.2200;
  let sg_base = n_12;
  let sg_met = clamp(n_14, 0.0, 1.0);
  let sg_rough = clamp(n_15, 0.045, 1.0);
  let sg_emi = n_13;
  let sg_l = normalize(sg.lightDirAndInt.xyz);
  let sg_lcol = vec3<f32>(sg.lightDirAndInt.w);
  let sg_h = normalize(sg_v + sg_l);
  let ndl = max(dot(sg_n, sg_l), 0.0);
  let ndv = max(dot(sg_n, sg_v), 0.001);
  let ndh = max(dot(sg_n, sg_h), 0.0);
  let a2 = (sg_rough * sg_rough) * (sg_rough * sg_rough);
  let dDen = (ndh * ndh * (a2 - 1.0) + 1.0);
  let dTerm = a2 / max(3.14159265 * dDen * dDen, 0.0001);
  let kG = ((sg_rough + 1.0) * (sg_rough + 1.0)) * 0.125;
  let gTerm = (ndv / (ndv * (1.0 - kG) + kG)) * (ndl / (ndl * (1.0 - kG) + kG + 0.0001));
  let f0 = mix(vec3<f32>(0.04), sg_base, sg_met);
  let fres = f0 + (vec3<f32>(1.0) - f0) * pow(1.0 - max(dot(sg_h, sg_v), 0.0), 5.0);
  let spec = (fres * dTerm * gTerm) / max(4.0 * ndv * ndl, 0.001);
  let diff = sg_base * (1.0 - sg_met) / 3.14159265;
  let lit = (diff + spec) * sg_lcol * ndl + sg_base * 0.14 + sg_emi;
  return vec4<f32>(lit, 1.0);
}
