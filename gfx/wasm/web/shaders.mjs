export const mesh = `
struct Draw {
  vp: mat4x4f, model: mat4x4f, normal: mat4x4f,
  camera: vec4f, light: vec4f, tint: vec4f, mat: vec4f,
}
@group(0) @binding(0) var<uniform> d: Draw;
@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var shadowSampler: sampler_comparison;
@group(1) @binding(2) var<storage, read> objects: array<Draw>;
fn shadowClip(world:vec3f) -> vec4f {
  let l = normalize(d.light.xyz);
  let u = normalize(cross(vec3f(0,1,0),l));
  let v = cross(l,u);
  return vec4f(dot(world,u)/5,dot(world,v)/5,0.5-dot(world,l)/15,1);
}
fn vertex(p:vec3f,n:vec3f) -> vec4f {
  // Thin jewelry shares the torus mesh, shrinking only its minor radius.
  let q = select(p,p-n*0.139,d.mat.z==3.0);
  return d.model*vec4f(q,1);
}
@vertex fn shadow(@location(0) p:vec3f,@location(1) n:vec3f) -> @builtin(position) vec4f {
  return shadowClip(vertex(p,n).xyz);
}
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
}
@vertex fn vs_main(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f) -> Vertex {
  let wp = vertex(p,n);
  return Vertex(d.vp * wp,wp.xyz,normalize((d.normal * vec4f(n,0)).xyz),uv);
}
@fragment fn fs_main(i: Vertex) -> @location(0) vec4f {
  if (any(d.tint.rgb>vec3f(1.0))) { return d.tint; }
  let n = normalize(i.normal);
  let v = normalize(d.camera.xyz - i.world);
  let l = normalize(d.light.xyz);
  let h = normalize(v+l);
  let nl = saturate(dot(n,l));
  let nv = max(dot(n,v),0.001);
  let nh = saturate(dot(n,h));
  let metal = d.mat.x;
  let rough = max(d.mat.y,0.07);
  let a2 = rough*rough*rough*rough;
  let q = nh*nh*(a2-1)+1;
  let dist = a2 / (3.141593*q*q);
  let f0 = mix(vec3f(0.04),d.tint.rgb,metal);
  let fresnel = f0+(1-f0)*pow(1-saturate(dot(v,h)),5);
  let k = (rough+1)*(rough+1)/8;
  let vis = 0.25 / (mix(nv,1.0,k)*mix(nl,1.0,k));
  let diffuse = (1-metal)*d.tint.rgb*(1-fresnel)/3.141593;
  var visibility = 1.0;
  if ((u32(d.mat.w)&1u)!=0u) {
    let light = shadowClip(i.world);
    let st = vec2f(0.5)+light.xy*vec2f(0.5,-0.5);
    if(all(st>=vec2f(0)) && all(st<=vec2f(1))) {
      visibility = textureSampleCompareLevel(shadowMap,shadowSampler,st,light.z-0.0015);
    }
  }
  var c = (diffuse + dist*vis*fresnel)*nl*d.light.w*visibility;
  let r = reflect(-v,n);
  let env = mix(vec3f(0.12,0.08,0.18),vec3f(0.42,0.68,1.0),saturate(r.y*0.5+0.5));
  c += d.tint.rgb*0.18 + env*f0;
  if ((u32(d.mat.w)&2u)!=0u) {
    c += vec3f(1.0,0.21,0.12)*saturate(dot(n,normalize(vec3f(-2,1,-1)-i.world)))*d.tint.rgb;
  }
  if (d.mat.w>=128.0) {
    let start = u32(d.mat.w)>>7u;
    for (var k=start;k<start+24u;k++) {
      let delta = objects[k].model[3].xyz-i.world;
      let dist2 = dot(delta,delta);
      if (dist2 < 2.4025) {
        let factor = max(dot(n,normalize(delta)),0.0)*pow(1-dist2/2.4025,2);
        c += objects[k].tint.rgb * factor * d.tint.rgb * 0.5;
      }
    }
  }
  return vec4f(c,1);
}
@fragment fn core(i: Vertex) -> @location(0) vec4f {
  let odd = (i.uv.x<0.5)!=(i.uv.y<0.5);
  return d.tint * select(vec4f(1),vec4f(210.0/255,220.0/255,1,1),odd);
}
`
export const post = `
struct Settings { flags:f32, exposure:f32, bloom:f32, focus:f32, blur:f32, mood:f32, core:f32, time:f32 }
@group(0) @binding(0) var<uniform> s: Settings;
@group(0) @binding(1) var src:texture_2d<f32>;
@group(0) @binding(2) var depth:texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) n:u32) -> @builtin(position) vec4f {
  return vec4f(f32(n&1u)*4-1,f32(n&2u)*2-1,0,1);
}
fn load(p:vec2i) -> vec3f {
  return textureLoad(src,clamp(p,vec2i(0),vec2i(textureDimensions(src))-1),0).rgb;
}
@fragment fn fs(@builtin(position) pos:vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  var c = load(p);
  if (s.core>0) {
    if (all(p>=vec2i(4)) && all(p<vec2i(28))) { return vec4f(0,1,1,1); }
    return vec4f(c,1);
  }
  let f = u32(s.flags);
  let z = textureLoad(depth,p,0);
  let distance = 5.0 / (50.0-z*49.9);
  if (z==1.0) {
    let v = pos.xy / vec2f(textureDimensions(src));
    let tint = array<vec3f,4>(vec3f(0.16,0.08,0.32),vec3f(0.44,0.18,0.04),vec3f(0.05,0.3,0.27),vec3f(0.42,0.08,0.04));
    c = tint[u32(s.mood)%4u]*pow(1-v.y,2)+vec3f(0.012,0.02,0.05);
  }
  if ((f&4u)!=0u) {
    var occlusion = 0.0;
    for (var k = 0; k < 8; k++) {
      let a = f32(k)*0.785398;
      let d = textureLoad(depth,p+vec2i(4*vec2f(cos(a),sin(a))),0);
      occlusion += select(0.0,1.0,d>z-0.007 && d<z-0.0007);
    }
    c *= 1-occlusion*0.064;
  }
  if ((f&8u)!=0u && z<1.0) {
    let radius = clamp(s.blur*abs(distance-s.focus)/distance,0.0,12.0);
    var sum = c;
    for(var k=0;k<8;k++) {
      let a = f32(k)*0.785398;
      sum += load(p+vec2i(radius*vec2f(cos(a),sin(a))));
    }
    c = mix(c,sum/9,saturate(radius));
  }
  if ((f&16u)!=0u) {
    var glow = vec3f(0);
    for(var k=0;k<12;k++) {
      let a = f32(k)*2.39996;
      glow += max(load(p+vec2i(sqrt(f32(k))*3*vec2f(cos(a),sin(a))))-1,vec3f(0));
    }
    c += glow * (s.bloom/12);
  }
  if ((f&32u)!=0u) {
    let avg = (load(p+vec2i(1,0))+load(p-vec2i(1,0))+load(p+vec2i(0,1))+load(p-vec2i(0,1)))*0.25;
    if (z<1 && length(c-avg)>0.18) { c = mix(c,avg,0.25); }
  }
  c *= s.exposure;
  if ((f&64u)!=0u) {
    c = saturate((log2(max(c,vec3f(1e-6)))+10.0)/15.0);
    c = c*c*(3-2*c);
  } else { c = pow(c/(1+c),vec3f(0.4545)); }
  return vec4f(c,1);
}
`
