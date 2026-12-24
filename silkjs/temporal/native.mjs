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
// calendarNative in runtime.silk.
export function calendar(op, a, b, c, d, e, f) {
  return hook(op, a, b, c, d, e, f);
}

// ASCII-only lowercase, leaving other code units unchanged.
export function asciiLowercase(str) {
  return hook('lower', str);
}

// The common shapes of an RFC 9557 date-time string, as
// [year, month, day, hasTime, hour, minute, second, fraction, offset, z,
//  time zone, annotations], or undefined to fall back to the full grammar.
export function parseDateTime(str) {
  return hook('parseDateTime', str);
}

// [year, month, day, hour, minute, second, millisecond, microsecond,
//  nanosecond, epochMilliseconds] at BigInt epoch nanoseconds plus a Number
// offset in nanoseconds.
export function isoParts(epochNanoseconds, offsetNanoseconds) {
  return hook('isoParts', epochNanoseconds, offsetNanoseconds);
}

// ISO 8601 text: a date unless year is undefined, then a time unless hour is
// undefined. precision is 'auto', 'minute' or 0 to 9 fractional digits.
export function format(year, month, day, hour, minute, second, subSecondNanoseconds, precision) {
  const digits = precision === 'auto' ? -1 : precision === 'minute' ? -2 : precision;
  return hook('format', year, month, day, hour, minute, second, subSecondNanoseconds, digits);
}

// [years, months, weeks, days] between ISO epoch days, with largest unit
// 0 year, 1 month, 2 week or 3 day; undefined outside the supported range.
export function isoUntil(oneEpochDays, twoEpochDays, unitCode) {
  return hook('isoUntil', oneEpochDays, twoEpochDays, unitCode);
}

// Native internal slots: temporalSlots('create', object),
// ('has', object, mask), ('get', object, id) and ('set', object, id, value).
export const temporalSlots = hook;

const defineProperty = Object.defineProperty;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;

// Replace methods and getters of target with engine functions. entries maps
// a property name to a method id (see temporalMethod in runtime.silk), and
// prototype is the intrinsic prototype for objects the methods create. The
// engine falls back to the replaced function when it declines a call.
export function installNative(target, entries, prototype = undefined) {
  for (const key in entries) {
    const desc = getOwnPropertyDescriptor(target, key);
    if (desc === undefined) continue;
    if (desc.get !== undefined) desc.get = hook('native', entries[key], desc.get, prototype);
    else desc.value = hook('native', entries[key], desc.value, prototype);
    defineProperty(target, key, desc);
  }
}

// An engine function for method id that calls fallback whenever the engine
// declines, such as the constructor fast paths (ids x99): they take the new
// object and the constructor's arguments and return true once they filled
// its slots.
export function nativeFunction(id, fallback) {
  return hook('native', id, fallback, undefined);
}

// Constructors take their optional arguments without default parameter
// syntax (defaults cost a branch each in the VM before the native fast
// path can run), so restore the spec length here.
export function setLength(constructor, length) {
  defineProperty(constructor, 'length', { value: length, writable: false, enumerable: false, configurable: true });
}
