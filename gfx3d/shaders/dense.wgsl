// Picks the pieces of dense meshes that every view needs, on the GPU. See dense.silk for what the words mean.
// A list of tree nodes is worked through round by round: every node that is too coarse puts its children at the end.
@group(3) @binding(0) var<uniform> frame: Frame;

struct Plan {
  // 0: no picture of the last frame to hide things with. 1: things behind the last frame wait. 2: those that waited.
  mode: u32,
  // How many nodes may stand in the list, how many may wait behind it, how many pieces and triangles fit.
  room: u32, waits: u32, pieces: u32, triangles: u32,
  // The batches of this pass, and the view that the last frame had.
  first: u32, batches: u32, past: u32,
  // The depth picture.
  wide: u32, high: u32, levels: u32, trackDetail: u32,
}
struct Sight {
  viewProj: mat4x4f,
  // w: 1 for a view without perspective.
  eye: vec4f,
  // Pixels that one metre covers at a distance of one metre, over how many pixels an error may cover. Then the nearest distance.
  sharp: f32, near: f32, pad0: f32, pad1: f32,
}
@group(0) @binding(0) var<uniform> plan: Plan;
@group(0) @binding(1) var<storage, read> objects: array<Object>;
@group(0) @binding(2) var<storage, read> words: array<u32>;
@group(0) @binding(3) var<storage, read> sights: array<Sight>;
// Object, place of the node in `words`, batch, view.
@group(0) @binding(4) var<storage, read_write> list: array<vec4u>;
@group(0) @binding(5) var<storage, read_write> counts: array<atomic<u32>>;
// Object, place of the piece in `words`, its first triangle in the batch, batch.
@group(0) @binding(6) var<storage, read_write> seen: array<vec4u>;
@group(0) @binding(7) var<storage, read> depths: array<f32>;
@group(1) @binding(0) var<storage, read_write> calls: array<u32>;
@group(1) @binding(0) var<storage, read_write> corners: array<u32>;

// Places in `counts`. Behind them, two numbers for each batch: its triangles, and where they start.
const TAIL = 0u;
const DONE = 1u;
const START = 2u;
const END = 3u;
const WAITING = 4u;
const PIECES = 5u;
const EXPANDED = 6u;
const DRAWN = 7u;
const CAMERA_PIECES = 8u;
const CAMERA_TRIANGLES = 9u;
const SOURCE_PIECES = 10u;
const HEAD = 11u;
// Places in `calls`: two dispatches, then five numbers for each batch.
const CALLS = 8u;
const LEAF = 0x80000000u;
const PIECE = 0x80000000u;

fn number(at: u32) -> f32 { return bitcast<f32>(words[at]); }
fn three(at: u32) -> vec3f { return vec3f(number(at), number(at + 1u), number(at + 2u)); }

// The most that a matrix makes anything longer.
fn sizeOf(o: Object) -> f32 {
  let x = vec3f(o.now0.x, o.now1.x, o.now2.x);
  let y = vec3f(o.now0.y, o.now1.y, o.now2.y);
  let z = vec3f(o.now0.z, o.now1.z, o.now2.z);
  let xy = abs(dot(x, y));
  let yz = abs(dot(y, z));
  let zx = abs(dot(z, x));
  return sqrt(max(dot(x, x) + xy + zx, max(dot(y, y) + xy + yz, dot(z, z) + yz + zx)));
}
// Whether the error of a group would show. Never less for a group that was made from this one.
fn coarse(node: u32, o: Object, v: Sight, size: f32, more: f32) -> bool {
  let error = number(node + 7u);
  if (error > 1e38) { return true; }
  let c = three(node);
  // The difference first, so that nothing is lost far away from the middle of the world.
  let p = vec3f(dot(o.now0.xyz, c) + (o.now0.w - v.eye.x), dot(o.now1.xyz, c) + (o.now1.w - v.eye.y), dot(o.now2.xyz, c) + (o.now2.w - v.eye.z));
  let reach = select(max(length(p) - number(node + 3u) * size, v.near), 1.0, v.eye.w > 0.5);
  return error * more * size * v.sharp > reach;
}

// From the space of an object straight to the picture.
struct Rows { x: vec4f, y: vec4f, z: vec4f, w: vec4f }
fn rowOf(m: mat4x4f, i: u32, a: vec4f, b: vec4f, c: vec4f) -> vec4f {
  return a * m[0][i] + b * m[1][i] + c * m[2][i] + vec4f(0.0, 0.0, 0.0, m[3][i]);
}
fn rowsOf(m: mat4x4f, a: vec4f, b: vec4f, c: vec4f) -> Rows {
  return Rows(rowOf(m, 0u, a, b, c), rowOf(m, 1u, a, b, c), rowOf(m, 2u, a, b, c), rowOf(m, 3u, a, b, c));
}
fn behind(plane: vec4f, c: vec3f, e: vec3f) -> bool {
  return dot(plane.xyz, c) + plane.w + dot(abs(plane.xyz), e) < -1e-6 * abs(plane.w);
}
fn outside(r: Rows, c: vec3f, e: vec3f) -> bool {
  return behind(r.w + r.x, c, e) || behind(r.w - r.x, c, e) || behind(r.w + r.y, c, e) || behind(r.w - r.y, c, e) ||
    behind(r.w - r.z, c, e) || behind(r.z, c, e);
}
// Whether the depth picture is nearer than all of a box. Near is 1, far is 0.
fn hidden(r: Rows, c: vec3f, e: vec3f) -> bool {
  if (plan.levels == 0u) { return false; }
  var lo = vec2f(1e9);
  var hi = vec2f(-1e9);
  var nearest = 0.0;
  for (var i = 0u; i < 8u; i++) {
    let p = vec4f(c + e * vec3f(f32(i & 1u) * 2.0 - 1.0, f32((i >> 1u) & 1u) * 2.0 - 1.0, f32(i >> 2u) * 2.0 - 1.0), 1.0);
    let w = dot(r.w, p);
    let z = dot(r.z, p);
    // Reaches to the camera or behind it.
    if (w <= 1e-6 || z >= w) { return false; }
    let at = vec2f(dot(r.x, p), dot(r.y, p)) / w;
    lo = min(lo, at);
    hi = max(hi, at);
    nearest = max(nearest, z / w);
  }
  // The last frame knows nothing about what was beside it.
  if (plan.mode == 1u && (any(lo < vec2f(-1.0)) || any(hi > vec2f(1.0)))) { return false; }
  let size = vec2f(f32(plan.wide), f32(plan.high));
  let most = vec2i(i32(plan.wide) - 1, i32(plan.high) - 1);
  let a = clamp(vec2i(floor(vec2f(lo.x * 0.5 + 0.5, 0.5 - hi.y * 0.5) * size)), vec2i(0), most);
  let b = clamp(vec2i(floor(vec2f(hi.x * 0.5 + 0.5, 0.5 - lo.y * 0.5) * size)), vec2i(0), most);
  // The level at which the box touches two texels each way at the most.
  let d = max(max(b.x - a.x, b.y - a.y), 1);
  var k = firstLeadingBit(u32(d));
  if ((b.x >> k) - (a.x >> k) > 1 || (b.y >> k) - (a.y >> k) > 1) { k++; }
  k = min(k, plan.levels - 1u);
  var at = 0u;
  var wide = plan.wide;
  var high = plan.high;
  for (var i = 0u; i < k; i++) {
    at += wide * high;
    wide = max(wide / 2u, 1u);
    high = max(high / 2u, 1u);
  }
  let p = min(vec2u(a) >> vec2u(k), vec2u(wide, high) - 1u);
  let q = min(vec2u(b) >> vec2u(k), vec2u(wide, high) - 1u);
  let far = min(min(depths[at + p.y * wide + p.x], depths[at + p.y * wide + q.x]), min(depths[at + q.y * wide + p.x], depths[at + q.y * wide + q.x]));
  return nearest * 1.00001 < far;
}

fn show(it: vec4u, piece: u32) {
  let slot = atomicAdd(&counts[PIECES], 1u);
  let batch = it.z + plan.first;
  let triangles = words[piece + 10u] & 255u;
  let start = atomicAdd(&counts[HEAD + batch * 2u], triangles);
  if (plan.trackDetail != 0u && it.w == 0u) {
    atomicAdd(&counts[CAMERA_PIECES], 1u);
    atomicAdd(&counts[CAMERA_TRIANGLES], triangles);
    if (words[piece + 7u] == 0u) { atomicAdd(&counts[SOURCE_PIECES], 1u); }
  }
  // Whoever reads the counts makes more room.
  if (slot < plan.pieces) { seen[slot] = vec4u(it.x, piece, start, batch); }
}
fn wait(it: vec4u, what: u32) {
  if (plan.mode != 1u) { return; }
  let slot = atomicAdd(&counts[WAITING], 1u);
  if (slot < plan.waits) { list[plan.room + slot] = vec4u(it.x, what, it.zw); }
}

@compute @workgroup_size(64) fn walk(@builtin(global_invocation_id) id: vec3u) {
  let at = atomicLoad(&counts[START]) + id.x;
  if (at >= atomicLoad(&counts[END])) { return; }
  let it = list[at];
  let o = objects[it.x];
  let v = sights[it.w];
  let now = rowsOf(v.viewProj, o.now0, o.now1, o.now2);
  // Only the camera has a picture of the last frame.
  let hides = it.w == 0u && plan.mode != 0u;
  var then = now;
  if (plan.mode == 1u) { then = rowsOf(sights[plan.past].viewProj, o.old0, o.old1, o.old2); }
  let node = it.y & ~PIECE;
  if ((it.y & PIECE) != 0u) {
    if (!hidden(then, three(node), three(node + 4u))) { show(it, node); }
    return;
  }
  let size = sizeOf(o);
  let leaf = (words[node + 12u] & LEAF) != 0u;
  let count = words[node + 12u] & ~LEAF;
  let first = node + words[node + 11u];
  // First the node itself, then the pieces in it. All go through the same lines, so that the numbers are the same, too.
  let more = select(1.0002, 1.0, leaf);
  for (var i = 0u; i <= select(0u, count, leaf); i++) {
    let piece = first + (i - 1u) * 12u;
    var asked = node;
    if (i != 0u) { asked = piece - words[piece + 7u]; }
    let source = i != 0u && asked == piece;
    var big = false;
    if (!source) { big = coarse(asked, o, v, size, more); }
    if (i == 0u) {
      if (!big) { return; }
      let c = three(node + 4u);
      let e = three(node + 8u);
      if (outside(now, c, e)) { return; }
      if (hides && hidden(then, c, e)) {
        wait(it, node);
        return;
      }
      continue;
    }
    // Something finer takes its place.
    if (big) { continue; }
    let c = three(piece);
    let e = three(piece + 4u);
    if (outside(now, c, e)) { continue; }
    if (hides && hidden(then, c, e)) { wait(it, piece | PIECE); } else { show(it, piece); }
  }
  if (leaf) { return; }
  let slot = atomicAdd(&counts[TAIL], count);
  for (var i = 0u; i < count; i++) {
    if (slot + i < plan.room) { list[slot + i] = vec4u(it.x, first + i * 16u, it.zw); }
  }
}

// Asks for the next round, with what the last one added.
@compute @workgroup_size(1) fn turn() {
  let start = atomicLoad(&counts[DONE]);
  let end = min(atomicLoad(&counts[TAIL]), plan.room);
  atomicStore(&counts[START], start);
  atomicStore(&counts[END], end);
  atomicStore(&counts[DONE], end);
  calls[0] = (end - start + 63u) / 64u;
  calls[1] = 1u;
  calls[2] = 1u;
}
// The first round for everything that waited.
@compute @workgroup_size(1) fn again() {
  let n = min(atomicLoad(&counts[WAITING]), plan.waits);
  atomicStore(&counts[START], plan.room);
  atomicStore(&counts[END], plan.room + n);
  calls[0] = (n + 63u) / 64u;
  calls[1] = 1u;
  calls[2] = 1u;
}
// Gives every batch a stretch of the list of corners.
@compute @workgroup_size(1) fn share() {
  var sum = atomicLoad(&counts[DRAWN]);
  for (var b = plan.first; b < plan.first + plan.batches; b++) {
    let n = atomicLoad(&counts[HEAD + b * 2u]);
    atomicStore(&counts[HEAD + b * 2u + 1u], sum);
    let at = CALLS + b * 5u;
    calls[at] = min(n, plan.triangles - min(sum, plan.triangles)) * 3u;
    calls[at + 1u] = 1u;
    calls[at + 2u] = min(sum, plan.triangles) * 3u;
    calls[at + 3u] = 0u;
    calls[at + 4u] = 0u;
    sum += n;
  }
  atomicStore(&counts[DRAWN], sum);
  let start = atomicLoad(&counts[EXPANDED]);
  let end = min(atomicLoad(&counts[PIECES]), plan.pieces);
  atomicStore(&counts[START], start);
  atomicStore(&counts[END], end);
  atomicStore(&counts[EXPANDED], end);
  calls[4] = select(0u, 256u, end > start);
  calls[5] = (end - start + 255u) / 256u;
  calls[6] = 1u;
}
// Writes the corners of one piece: which piece, and which of its vertices.
@compute @workgroup_size(128) fn expand(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) t: u32) {
  let slot = atomicLoad(&counts[START]) + group.y * 256u + group.x;
  if (slot >= atomicLoad(&counts[END])) { return; }
  let it = seen[slot];
  if (t >= (words[it.y + 10u] & 255u)) { return; }
  let at = atomicLoad(&counts[HEAD + it.w * 2u + 1u]) + it.z + t;
  if (at >= plan.triangles) { return; }
  let c = words[it.y + words[it.y + 9u] + t];
  corners[at * 3u] = (slot << 8u) | (c & 255u);
  corners[at * 3u + 1u] = (slot << 8u) | ((c >> 8u) & 255u);
  corners[at * 3u + 2u] = (slot << 8u) | ((c >> 16u) & 255u);
}
