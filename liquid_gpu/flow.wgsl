struct Parameters {
  size: vec3u, count: u32,
  gravity: vec3f, sound: f32,
  tension: f32, viscosity: f32, friction: f32, adhesion: f32,
  velocity: vec3f, speedScale: f32,
  start: u32, slots: u32, offset: u32, seed: u32,
  bedUp: vec3f, search: f32,
  outlet: vec3f, radius: f32,
  normal: vec3f, jitter: f32,
  openFaces: u32,
}

struct Particle {
  position: vec3f, dye: f32,
  velocity: vec3f, alive: u32,
  affine: mat3x3f,
}

struct Cell {
  x: atomic<i32>, y: atomic<i32>, z: atomic<i32>,
  mass: atomic<i32>, dye: atomic<i32>,
}

struct Field { fill: f32, dye: f32, vx: f32, vy: f32, vz: f32 }
struct Spawn { x: f32, y: f32, z: f32, dye: f32, height: f32 }

@group(0) @binding(0) var<uniform> params: Parameters;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> cells: array<Cell>;
@group(0) @binding(3) var<storage, read_write> grid: array<vec4f>;
@group(0) @binding(4) var<storage, read> walls: array<f32>;
@group(0) @binding(5) var<storage, read_write> field: array<Field>;
@group(0) @binding(6) var<storage, read_write> survivors: array<Particle>;
@group(0) @binding(7) var<storage, read_write> ledger: array<atomic<u32>, 16>;
@group(0) @binding(8) var<storage, read> spawns: array<Spawn>;

const REST = 8.0;
const MASS = 1048576.0;
const MOMENTUM = 16777216.0;
const VELOCITY = 1073741824.0;
const MAX_SPEED = 0.35;
const INVALID_SPAWN = 1u;
const NUMERIC = 2u;
const OVERFLOW = 4u;
const CAPACITY = 8u;
const LIVE = 0u;
const SUPPLIED = 1u;
const REMOVED = 2u;

fn fail(reason: u32) {
  atomicOr(&ledger[3], reason);
}

fn account(kind: u32, dye: f32) -> u32 {
  let low = 4u + 2u * kind;
  let amount = u32(round(dye * MASS));
  let prior = atomicAdd(&ledger[low], amount);
  if (prior + amount < prior) { atomicAdd(&ledger[low + 1u], 1u); }
  return atomicAdd(&ledger[kind], 1u);
}

fn finite3(value: vec3f) -> bool {
  return all((bitcast<vec3u>(value) & vec3u(0x7f800000u)) != vec3u(0x7f800000u));
}

fn noise(index: u32) -> f32 {
  var bits = index * 747796405u + 2891336453u;
  bits = ((bits >> ((bits >> 28u) + 4u)) ^ bits) * 277803737u;
  bits = (bits >> 22u) ^ bits;
  return f32(bits >> 8u) / 16777216.0 - 0.5;
}

fn address(point: vec3i) -> u32 {
  let cell = vec3u(clamp(point, vec3i(0), vec3i(params.size) - 1));
  return (cell.z * params.size.y + cell.y) * params.size.x + cell.x;
}

const X = vec3i(1, 0, 0);
const Y = vec3i(0, 1, 0);
const Z = vec3i(0, 0, 1);

fn wallLayer(base: vec3i, fraction: vec2f) -> f32 {
  let lower = mix(walls[address(base)], walls[address(base + X)], fraction.x);
  let upper = mix(walls[address(base + Y)], walls[address(base + X + Y)], fraction.x);
  return mix(lower, upper, fraction.y);
}

fn distanceAt(point: vec3f) -> f32 {
  let base = floor(point - 0.5);
  let fraction = point - 0.5 - base;
  return mix(wallLayer(vec3i(base), fraction.xy), wallLayer(vec3i(base) + Z, fraction.xy), fraction.z);
}

fn wallNormal(point: vec3f) -> vec3f {
  let delta = 0.7;
  let gradient = vec3f(
    distanceAt(point + delta * vec3f(X)) - distanceAt(point - delta * vec3f(X)),
    distanceAt(point + delta * vec3f(Y)) - distanceAt(point - delta * vec3f(Y)),
    distanceAt(point + delta * vec3f(Z)) - distanceAt(point - delta * vec3f(Z)));
  return gradient / max(length(gradient), 1e-6);
}

fn place(slot: Spawn, index: u32) -> vec3f {
  var point = vec3f(slot.x, slot.y, slot.z);
  for (var depth = 0.0; depth < params.search && distanceAt(point) > 0.5; depth += 0.25) {
    point -= params.bedUp * 0.25;
  }
  let seed = (params.seed + index) * 5u + 77u;
  let offset = vec3f(noise(seed), noise(seed + 1u), noise(seed + 2u));
  return point + params.bedUp * slot.height + params.jitter * offset;
}

@compute @workgroup_size(64) fn arrive(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.slots) { return; }
  let index = params.start + id.x;
  let source = params.offset + id.x;
  if (index >= arrayLength(&particles) || source >= arrayLength(&spawns)) {
    fail(CAPACITY);
    return;
  }
  particles[index].alive = 0u;
  let slot = spawns[source];
  if (slot.dye == -1.0) { return; }
  if (!(slot.dye >= 0.0 && slot.dye <= 1.0) || !finite3(vec3f(slot.x, slot.y, slot.z))) {
    fail(INVALID_SPAWN);
    return;
  }
  let point = place(slot, id.x);
  if (!finite3(point) || any(point < vec3f(2.0)) || any(point > vec3f(params.size) - 2.0)
      || distanceAt(point) < 0.0) {
    fail(INVALID_SPAWN);
    return;
  }
  particles[index] = Particle(point, slot.dye, params.velocity, 1u, mat3x3f());
  account(SUPPLIED, slot.dye);
}

struct Stencil { base: vec3i, weights: array<vec3f, 3> }

fn stencil(point: vec3f) -> Stencil {
  let base = floor(point - 1.0);
  let local = point - 0.5 - base;
  return Stencil(vec3i(base), array<vec3f, 3>(
    0.5 * (1.5 - local) * (1.5 - local),
    0.75 - (local - 1.0) * (local - 1.0),
    0.5 * (local - 0.5) * (local - 0.5)));
}

fn neighbor(index: i32) -> vec3i {
  return vec3i(index % 3, (index / 3) % 3, index / 9);
}

fn weight(kernel: Stencil, offset: vec3i) -> f32 {
  return kernel.weights[offset.x].x * kernel.weights[offset.y].y * kernel.weights[offset.z].z;
}

@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&cells)) { return; }
  atomicStore(&cells[id.x].x, 0);
  atomicStore(&cells[id.x].y, 0);
  atomicStore(&cells[id.x].z, 0);
  atomicStore(&cells[id.x].mass, 0);
  atomicStore(&cells[id.x].dye, 0);
}

fn addMass(index: u32, amount: i32) {
  let prior = atomicAdd(&cells[index].mass, amount);
  if (prior > 2147483647 - amount) { fail(OVERFLOW); }
}

fn addMomentum(index: u32, amount: vec3f) {
  if (!finite3(amount) || any(abs(amount) >= vec3f(2147483648.0))) {
    fail(NUMERIC);
    return;
  }
  let change = vec3i(round(amount));
  let prior = vec3i(atomicAdd(&cells[index].x, change.x),
                    atomicAdd(&cells[index].y, change.y),
                    atomicAdd(&cells[index].z, change.z));
  let sum = prior + change;
  if (any(((prior ^ sum) & (change ^ sum)) < vec3i(0))) { fail(OVERFLOW); }
}

@compute @workgroup_size(64) fn weigh(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.count) { return; }
  let particle = particles[id.x];
  if (particle.alive == 0u) { return; }
  let kernel = stencil(particle.position);
  for (var index = 0; index < 27; index++) {
    let offset = neighbor(index);
    let fraction = weight(kernel, offset);
    let cell = kernel.base + offset;
    let relative = vec3f(cell) + 0.5 - particle.position;
    let momentum = (particle.velocity + particle.affine * relative) * fraction;
    let targetCell = address(cell);
    addMomentum(targetCell, momentum * MOMENTUM);
    addMass(targetCell, i32(round(fraction * MASS)));
  }
}

fn massAt(index: u32) -> f32 {
  return f32(atomicLoad(&cells[index].mass)) / MASS;
}

@compute @workgroup_size(64) fn press(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.count) { return; }
  let particle = particles[id.x];
  if (particle.alive == 0u) { return; }
  let kernel = stencil(particle.position);
  var density = 0.0;
  for (var index = 0; index < 27; index++) {
    let offset = neighbor(index);
    density += weight(kernel, offset) * massAt(address(kernel.base + offset));
  }
  density = max(density, 1.0);
  let ratio = min(density / REST, 1.6);
  let pressure = max(REST * params.sound * params.sound / 3.0 * (ratio * ratio * ratio - 1.0), 0.0);
  let diagonal = mat3x3f(vec3f(X), vec3f(Y), vec3f(Z));
  let shear = (particle.affine + transpose(particle.affine)) * (params.viscosity * REST);
  let stress = shear - diagonal * pressure;
  for (var index = 0; index < 27; index++) {
    let offset = neighbor(index);
    let cell = kernel.base + offset;
    let relative = vec3f(cell) + 0.5 - particle.position;
    let impulse = (stress * relative) * (-4.0 / density * weight(kernel, offset));
    addMomentum(address(cell), impulse * MOMENTUM);
  }
}

fn fullness(point: vec3i) -> f32 {
  let index = address(point);
  return min(massAt(index) / REST, 1.0) + select(0.0, 0.75, walls[index] < 0.0);
}

fn gradient(point: vec3i) -> vec3f {
  return 0.5 * vec3f(fullness(point + X) - fullness(point - X),
                     fullness(point + Y) - fullness(point - Y),
                     fullness(point + Z) - fullness(point - Z));
}

fn direction(point: vec3i) -> vec3f {
  let slope = gradient(point);
  return slope / max(length(slope), 0.02);
}

fn surfaceForce(point: vec3i, mass: f32) -> vec3f {
  if (params.tension == 0.0) { return vec3f(0.0); }
  let slope = gradient(point);
  if (dot(slope, slope) <= 0.0004) { return vec3f(0.0); }
  let curvature = -0.5 * (direction(point + X).x - direction(point - X).x
                         + direction(point + Y).y - direction(point - Y).y
                         + direction(point + Z).z - direction(point - Z).z);
  return slope * (params.tension * clamp(curvature, -1.0, 1.0) / max(mass / REST, 0.35));
}

fn wallResponse(point: vec3f, distance: f32, velocity: vec3f) -> vec3f {
  if (distance >= 2.5) { return velocity; }
  let normal = wallNormal(point);
  var result = velocity;
  if (distance > 0.0) { result -= normal * params.adhesion * (1.0 - distance / 2.5); }
  if (distance < 0.6) {
    let release = clamp(-distance - 0.5, 0.0, 2.0) * 0.001;
    result += normal * max(0.0, release - dot(result, normal));
    result *= 1.0 - params.friction * clamp(1.2 - distance, 0.0, 2.0);
  }
  return result;
}

fn components(index: u32) -> vec3f {
  return vec3f(f32(atomicLoad(&cells[index].x)), f32(atomicLoad(&cells[index].y)),
               f32(atomicLoad(&cells[index].z)));
}

@compute @workgroup_size(64) fn settle(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= arrayLength(&cells)) { return; }
  let mass = massAt(index);
  if (mass < 1e-4) { grid[index] = vec4f(0.0); return; }
  let point = vec3i(i32(index % params.size.x), i32((index / params.size.x) % params.size.y),
                    i32(index / (params.size.x * params.size.y)));
  var velocity = components(index) / (MOMENTUM * mass) + params.gravity;
  velocity += surfaceForce(point, mass);
  velocity = wallResponse(vec3f(point) + 0.5, walls[index], velocity);
  let speed = length(velocity);
  if (speed > MAX_SPEED) { velocity *= MAX_SPEED / speed; }
  grid[index] = vec4f(velocity, mass);
}

fn crossesOutlet(start: vec3f, end: vec3f) -> bool {
  if (params.radius <= 0.0) { return false; }
  let before = dot(start - params.outlet, params.normal);
  let after = dot(end - params.outlet, params.normal);
  if (before > 0.0 || after <= 0.0) { return false; }
  let radial = mix(start, end, -before / (after - before)) - params.outlet;
  return dot(radial, radial) <= params.radius * params.radius;
}

fn transport(particle: Particle) -> Particle {
  let kernel = stencil(particle.position);
  var velocity = vec3f(0.0);
  var affine = mat3x3f();
  for (var index = 0; index < 27; index++) {
    let offset = neighbor(index);
    let cell = kernel.base + offset;
    let relative = vec3f(cell) + 0.5 - particle.position;
    let contribution = grid[address(cell)].xyz * weight(kernel, offset);
    velocity += contribution;
    affine += mat3x3f(contribution * relative.x, contribution * relative.y, contribution * relative.z);
  }
  var point = particle.position + velocity;
  let distance = distanceAt(point);
  if (distance < 0.3) {
    point += wallNormal(point) * (0.3 - distance) * 0.5;
    if (distanceAt(point) < 0.0) { point = particle.position; velocity = vec3f(0.0); }
  }
  return Particle(point, particle.dye, velocity, 1u, affine * 4.0);
}

@compute @workgroup_size(64) fn carry(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.count) { return; }
  let old = particles[id.x];
  if (old.alive == 0u) { return; }
  var next = transport(old);
  if (!finite3(next.position) || !finite3(next.velocity)) { fail(NUMERIC); return; }
  var removed = crossesOutlet(old.position, next.position);
  for (var axis = 0u; axis < 3u; axis++) {
    let upper = f32(params.size[axis]) - 2.0;
    let position = next.position[axis];
    if (position < 2.0 || position > upper) {
      let face = axis * 2u + select(0u, 1u, position > upper);
      removed = removed || (params.openFaces & (1u << face)) != 0u;
      next.position[axis] = clamp(position, 2.0, upper);
      next.velocity[axis] = 0.0;
    }
  }
  if (removed) {
    account(REMOVED, old.dye);
    next.alive = 0u;
  }
  particles[id.x] = next;
}

fn keep(particle: Particle) {
  let index = account(LIVE, particle.dye);
  if (index >= arrayLength(&survivors)) { fail(CAPACITY); return; }
  survivors[index] = particle;
}

@compute @workgroup_size(64) fn compact(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.count || particles[id.x].alive == 0u) { return; }
  keep(particles[id.x]);
}

fn edgeWeights(fraction: u32) -> vec2u {
  let distances = vec2u(32768u - fraction, fraction);
  return (distances * distances + 1024u) >> vec2u(11u);
}

fn splitMass(mass: u32, weights: vec2u) -> vec3u {
  let high = (mass >> 10u) * (weights >> vec2u(10u));
  let crossTerms = (mass & 1023u) * (weights >> vec2u(10u)) + (mass >> 10u) * (weights & vec2u(1023u));
  let low = (mass & 1023u) * (weights & vec2u(1023u));
  let edges = high + (((crossTerms << vec2u(10u)) + low + 524288u) >> vec2u(20u));
  return vec3u(edges.x, mass - edges.x - edges.y, edges.y);
}

fn snapshot(particle: Particle, measureVelocity: bool) {
  if (particle.alive == 0u) { return; }
  if (!measureVelocity) { keep(particle); }
  let base = floor(particle.position);
  let fraction = vec3u((particle.position - base) * 32768.0);
  let alongX = splitMass(u32(MASS), edgeWeights(fraction.x));
  let weightsY = edgeWeights(fraction.y);
  let weightsZ = edgeWeights(fraction.z);
  var prefix = 0u;
  var priorDye = 0;
  for (var column = 0; column < 3; column++) {
    let alongY = splitMass(alongX[column], weightsY);
    for (var row = 0; row < 3; row++) {
      let alongZ = splitMass(alongY[row], weightsZ);
      for (var layer = 0; layer < 3; layer++) {
        let amount = alongZ[layer];
        if (amount == 0u) { continue; }
        let cell = address(vec3i(base) - 1 + vec3i(column, row, layer));
        if (measureVelocity) {
          let total = atomicLoad(&cells[cell].mass);
          if (total <= 0) { fail(NUMERIC); continue; }
          let share = f32(amount) / f32(total);
          addMomentum(cell, particle.velocity * (share * VELOCITY));
        } else {
          prefix += amount;
          let dye = i32(round(f32(prefix) * particle.dye));
          addMass(cell, i32(amount));
          atomicAdd(&cells[cell].dye, dye - priorDye);
          priorDye = dye;
        }
      }
    }
  }
}

@compute @workgroup_size(64) fn count(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.count) { snapshot(particles[id.x], false); }
}

@compute @workgroup_size(64) fn attributes(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.count) { snapshot(particles[id.x], true); }
}

@compute @workgroup_size(64) fn show(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= arrayLength(&cells)) { return; }
  let mass = massAt(index);
  if (mass <= 0.0) { field[index] = Field(); return; }
  let dye = f32(atomicLoad(&cells[index].dye)) / MASS;
  let velocity = components(index) / VELOCITY * params.speedScale;
  if (!finite3(velocity)) { fail(NUMERIC); return; }
  let ratio = select(dye / mass, 1.0, dye == mass);
  let concentration = bitcast<f32>(min(bitcast<u32>(ratio), bitcast<u32>(1.0)));
  field[index] = Field(mass / REST, concentration, velocity.x, velocity.y, velocity.z);
}
