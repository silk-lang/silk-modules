// The engine's time zone services. The VM installs a hidden __temporal
// hook on the global object; take it once and remove it.
const hook = globalThis.__temporal;
delete globalThis.__temporal;
const MapCtor = Map;
const mapGet = Map.prototype.get;
const mapSet = Map.prototype.set;
const apply = Reflect.apply;
const toLowerCase = String.prototype.toLowerCase;

const zones = new MapCtor();

// The IANA name and primary name of `identifier`, ignoring ASCII case, and
// the index of its zone, or undefined.
export function lookupZone(identifier) {
  const key = apply(toLowerCase, identifier, []);
  let entry = apply(mapGet, zones, [key]);
  if (entry === undefined) {
    const index = hook('find', identifier);
    if (index < 0) return undefined;
    const zone = hook('zoneOf', index);
    entry = { identifier: hook('name', index), primaryIdentifier: hook('name', zone), zone };
    apply(mapSet, zones, [key, entry]);
  }
  return entry;
}

function zoneIndex(identifier) {
  const entry = lookupZone(identifier);
  return entry === undefined ? -1 : entry.zone;
}

// Seconds east of UTC at UTC second `seconds`.
export function offsetSeconds(identifier, seconds) {
  return hook('offset', zoneIndex(identifier), seconds);
}

// The first transition after UTC second `seconds`, in seconds, or null.
export function nextTransitionSeconds(identifier, seconds) {
  return hook('next', zoneIndex(identifier), seconds);
}

// The last transition before UTC second `seconds`, in seconds, or null.
export function previousTransitionSeconds(identifier, seconds) {
  return hook('previous', zoneIndex(identifier), seconds);
}

export function availableZones() {
  return hook('zones');
}

export function localZone() {
  return hook('local');
}

// CLOCK_REALTIME as a BigInt count of nanoseconds.
export function nowNanoseconds() {
  return hook('now');
}

// Calendar services: hook('cal...', kind, ...) as documented beside
// calendarNative in runtime.vel.
export function calendar(op, a, b, c, d, e, f) {
  return hook(op, a, b, c, d, e, f);
}
